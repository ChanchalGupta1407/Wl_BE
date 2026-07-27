const Campaign = require('../../models/campaign');
const User = require('../../models/user');
const { createAndQueueNotification } = require('../../services/notificationService');
const logger = require('../../utils/logger');

/**
 * Shared audience query builder (mirrors campaignController.buildAudienceQuery)
 */
const buildAudienceQuery = (filter) => {
  const query = { isDeleted: false, isBlocked: { $ne: true }, isVerified: true };

  if (filter.role && filter.role !== 'all') query.role = filter.role;

  if (filter.city) {
    query.$or = [
      { leadCity: { $regex: filter.city, $options: 'i' } },
      { 'address.city': { $regex: filter.city, $options: 'i' } },
    ];
  }

  if (filter.lastActivityDays) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - filter.lastActivityDays);
    query.updatedAt = { $gte: cutoff };
  }

  if (filter.tags && filter.tags.length > 0) {
    query.leadTags = { $in: filter.tags };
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
