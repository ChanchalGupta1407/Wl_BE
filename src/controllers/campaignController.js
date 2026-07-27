const Campaign = require('../models/campaign');
const User = require('../models/user');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { sendEmail } = require('../helper/emailService');
const logger = require('../utils/logger');

/**
 * @description Helper to build Mongoose query from audienceFilter
 */
const buildAudienceQuery = (filter) => {
  const baseQuery = { isDeleted: false, isBlocked: { $ne: true }, isVerified: true };
  const filterConditions = {};

  if (filter.role && filter.role !== 'all') {
    filterConditions.role = filter.role;
  }

  if (filter.city) {
    filterConditions.$or = [
      { leadCity: { $regex: filter.city, $options: 'i' } },
      { 'address.city': { $regex: filter.city, $options: 'i' } },
    ];
  }

  if (typeof filter.isVerified === 'boolean') {
    filterConditions.isVerified = filter.isVerified;
  }

  if (filter.lastActivityDays) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - filter.lastActivityDays);
    filterConditions.updatedAt = { $gte: cutoffDate };
  }

  if (filter.tags && filter.tags.length > 0) {
    filterConditions.leadTags = { $in: filter.tags };
  }

  const query = { ...baseQuery };

  const hasIncludes = filter.manualIncludes && filter.manualIncludes.length > 0;
  const hasExcludes = filter.manualExcludes && filter.manualExcludes.length > 0;
  const hasFilters = Object.keys(filterConditions).length > 0;

  // We want: (Filters match OR email in manualIncludes) AND email NOT IN manualExcludes
  if (hasIncludes) {
      if (hasFilters || filter.role === 'all') {
          // If role='all', we have no filterConditions but we want to include all users by default
          const filterPart = hasFilters ? filterConditions : {};
          query.$or = [
              filterPart,
              { email: { $in: filter.manualIncludes } }
          ];
      } else {
          // No filters at all, just manual includes
          query.email = { $in: filter.manualIncludes };
      }
  } else {
      // No manual includes, just apply standard filters
      Object.assign(query, filterConditions);
  }

  if (hasExcludes) {
      // If we already have email condition, use $and to append it
      if (query.email) {
          query.$and = [{ email: query.email }, { email: { $nin: filter.manualExcludes } }];
          delete query.email;
      } else {
          query.email = { $nin: filter.manualExcludes };
      }
  }

  return query;
};

/**
 * @description Creates a new campaign
 */
exports.createCampaign = asyncErrorHandler(async (req, res) => {
  const { name, subject, htmlContent, audienceFilter, scheduledAt, fromName, fromEmail, replyTo } =
    req.body;
  const adminId = req.user.user_id;

  const campaign = await Campaign.create({
    name,
    subject,
    htmlContent,
    audienceFilter,
    scheduledAt,
    fromName,
    fromEmail,
    replyTo,
    createdBy: adminId,
    status: scheduledAt ? 'Scheduled' : 'Draft',
  });

  // Calculate audience estimate
  const query = buildAudienceQuery(audienceFilter || {});
  const estimate = await User.countDocuments(query);
  campaign.recipientsCount = estimate;
  await campaign.save();

  success(res, 201, 'Campaign created successfully', { data: campaign });
});

/**
 * @description Retrieves all campaigns
 */
exports.getAllCampaigns = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, status, search } = req.query;
  const query = { isDeleted: false };

  if (status) query.status = status;
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { subject: { $regex: search, $options: 'i' } },
    ];
  }

  const campaigns = await Campaign.find(query)
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const total = await Campaign.countDocuments(query);

  success(res, 200, 'Campaigns fetched successfully', {
    data: campaigns,
    pagination: {
      total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
    },
  });
});

const { createAndQueueNotification } = require('../services/notificationService');

/**
 * @description Triggers the broadcast for a campaign
 */
exports.sendCampaignNow = asyncErrorHandler(async (req, res) => {
  const { campaignId } = req.params;
  const campaign = await Campaign.findById(campaignId);

  if (!campaign) return error(res, 404, 'Campaign not found');
  if (campaign.status === 'Sent' || campaign.status === 'Sending') {
    return error(res, 400, 'Campaign already sent or in progress');
  }

  const query = buildAudienceQuery(campaign.audienceFilter);
  const recipients = await User.find(query).select('email name _id');

  if (recipients.length === 0) {
    return error(res, 400, 'No recipients found for this audience filter');
  }

  // Update status to Sending
  campaign.status = 'Sending';
  campaign.recipientsCount = recipients.length;
  await campaign.save();

  // Process in background: Push each recipient to the SNS/SQS pipeline
  setImmediate(async () => {
    let pushedCount = 0;
    let failedCount = 0;

    for (const recipient of recipients) {
      try {
        await createAndQueueNotification(
          recipient._id,
          'CAMPAIGN_EMAIL',
          'general_notification', // Base template
          {
            message: campaign.htmlContent,
            recipientName: recipient.name || 'User',
          },
          campaign.subject, // FCM Title (if used, but here used for internal ref)
          campaign.subject, // FCM Body
          { campaignId: campaign._id.toString(), url: '/' }, // FCM Data
          null, // bookingId
          campaign.subject,
          'general_notification',
          {
            message: campaign.htmlContent,
            recipientName: recipient.name || 'User',
          },
          null, // whatsappMessage
          null, // whatsappTemplateName
          {}, // whatsappTemplateContext
          { fromEmail: campaign.fromEmail, fromName: campaign.fromName, replyTo: campaign.replyTo } // emailOptions
        );
        pushedCount++;
      } catch (err) {
        logger.error(`Failed to queue campaign ${campaignId} for ${recipient.email}:`, err);
        failedCount++;
      }
    }

    // Note: 'Sent' here means successfully queued for all recipients
    campaign.status = pushedCount > 0 ? 'Sent' : 'Failed';
    campaign.sentAt = new Date();
    campaign.metrics.totalSent = pushedCount;
    campaign.metrics.totalFailed = failedCount;
    await campaign.save();

    logger.info(
      `Campaign ${campaignId} queuing completed. Pushed: ${pushedCount}, Failed: ${failedCount}`,
    );
  });

  success(res, 200, 'Campaign broadcast started via SQS pipeline');
});

/**
 * @description Fetches audience estimate
 */
exports.getAudienceEstimate = asyncErrorHandler(async (req, res) => {
  const filter = req.body.audienceFilter || {};
  const query = buildAudienceQuery(filter);
  const count = await User.countDocuments(query);
  success(res, 200, 'Audience estimate fetched', { data: { count } });
});

/**
 * @description Returns a paginated preview of users who match the audience filter
 */
exports.getAudiencePreview = asyncErrorHandler(async (req, res) => {
  const filter = req.body.audienceFilter || {};
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.limit) || 20, 100); // cap at 100

  const query = buildAudienceQuery(filter);
  query.email = { $exists: true, $nin: [null, ''] }; // ensure they have an email
  query.marketingOptOut = { $ne: true }; // respect opt-outs in preview too

  const [users, total] = await Promise.all([
    User.find(query)
      .select('name email role leadCity address updatedAt')
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(query),
  ]);

  const previewUsers = users.map((u) => ({
    _id: u._id,
    name: u.name || 'Unnamed',
    email: u.email,
    role: u.role,
    city: u.leadCity || u.address?.city || '—',
    lastActive: u.updatedAt,
  }));

  success(res, 200, 'Audience preview fetched', {
    data: previewUsers,
    pagination: {
      total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
    },
  });
});

/**
 * @description Soft deletes a campaign
 */
exports.deleteCampaign = asyncErrorHandler(async (req, res) => {
  const { campaignId } = req.params;
  const campaign = await Campaign.findByIdAndUpdate(campaignId, { isDeleted: true }, { new: true });

  if (!campaign) return error(res, 404, 'Campaign not found');
  success(res, 200, 'Campaign deleted successfully');
});
