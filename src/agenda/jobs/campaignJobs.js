const Campaign = require('../../models/campaign');
const User = require('../../models/user');
const { createAndQueueNotification } = require('../../services/notificationService');
const logger = require('../../utils/logger');

/**
 * Shared audience query builder (mirrors campaignController.buildAudienceQuery)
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

module.exports = function (agenda) {
  /**
   * @description Polls for campaigns in 'Scheduled' status whose scheduledAt <= now and dispatches them.
   * Registered in agendaManager.js as a recurring every-5-minute job.
   */
  agenda.define('send_scheduled_campaigns', async (job) => {
    logger.info('[Agenda] Checking for due scheduled campaigns...');

    const dueCampaigns = await Campaign.find({
      status: 'Scheduled',
      scheduledAt: { $lte: new Date() },
      isDeleted: false,
    });

    if (dueCampaigns.length === 0) {
      logger.info('[Agenda] No scheduled campaigns due.');
      return;
    }

    logger.info(`[Agenda] Found ${dueCampaigns.length} campaign(s) due for dispatch.`);

    for (const campaign of dueCampaigns) {
      try {
        // Mark as Sending immediately to prevent double-dispatch
        campaign.status = 'Sending';
        await campaign.save();

        const query = buildAudienceQuery(campaign.audienceFilter || {});
        const recipients = await User.find(query).select('email name _id');

        if (recipients.length === 0) {
          logger.warn(`[Agenda] Campaign ${campaign._id} has no recipients. Marking as Failed.`);
          campaign.status = 'Failed';
          await campaign.save();
          continue;
        }

        campaign.recipientsCount = recipients.length;
        await campaign.save();

        let pushedCount = 0;
        let failedCount = 0;

        for (const recipient of recipients) {
          try {
            await createAndQueueNotification(
              recipient._id,
              'CAMPAIGN_EMAIL',
              'general_notification',
              {
                message: campaign.htmlContent,
                recipientName: recipient.name || 'User',
              },
              campaign.subject,
              campaign.subject,
              { campaignId: campaign._id.toString(), url: '/' },
              null,
              campaign.subject,
              'general_notification',
              {
                message: campaign.htmlContent,
                recipientName: recipient.name || 'User',
              },
              null,
              null,
              {},
              { fromEmail: campaign.fromEmail, fromName: campaign.fromName, replyTo: campaign.replyTo },
            );
            pushedCount++;
          } catch (err) {
            logger.error(
              `[Agenda] Campaign ${campaign._id} — failed to queue for ${recipient.email}:`,
              err,
            );
            failedCount++;
          }
        }

        campaign.status = pushedCount > 0 ? 'Sent' : 'Failed';
        campaign.sentAt = new Date();
        campaign.metrics = {
          ...campaign.metrics,
          totalSent: pushedCount,
          totalFailed: failedCount,
        };
        await campaign.save();

        logger.info(
          `[Agenda] Campaign ${campaign._id} dispatched. Pushed: ${pushedCount}, Failed: ${failedCount}`,
        );
      } catch (err) {
        logger.error(`[Agenda] Error processing campaign ${campaign._id}:`, err);
        // Reset to Scheduled so next run can retry (avoid stuck in Sending)
        try {
          await Campaign.findByIdAndUpdate(campaign._id, { status: 'Scheduled' });
        } catch (resetErr) {
          logger.error(`[Agenda] Failed to reset campaign ${campaign._id} status:`, resetErr);
        }
      }
    }
  });
};
