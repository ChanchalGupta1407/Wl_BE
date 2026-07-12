const Entity = require('../../models/entity');
const User = require('../../models/user');
const notificationService = require('../../services/notificationService');
const { NOTIFICATION_TYPES } = require('../../config/notificationTypes');
const logger = require('../../utils/logger');

module.exports = function (agenda) {
  agenda.define('vendor_payment_reminder', async (job) => {
    logger.info('[Agenda] Running Weekly Vendor Payment Reminder...');
    try {
      const entitiesNeedingPayment = await Entity.find({
        cashoutFrequency: 'Weekly',
        walletBalance: { $gt: 0 },
        isDeleted: false,
      }).select('name walletBalance');

      if (entitiesNeedingPayment.length === 0) {
        logger.info('[Agenda] No entities found needing weekly payment.');
        return;
      }

      const admins = await User.find({ role: 'admin', isDeleted: false }).select('_id email');

      if (admins.length === 0) {
        logger.warn('[Agenda] No admin users found to receive notifications.');
        return;
      }

      const entitiesSummary = entitiesNeedingPayment
        .map((e) => `${e.name}: ₹${(e.walletBalance / 100).toFixed(2)}`)
        .join('\n');

      const totalAmount = entitiesNeedingPayment.reduce((sum, e) => sum + e.walletBalance, 0) / 100;

      for (const admin of admins) {
        try {
          await notificationService.createAndQueueNotification(
            admin._id,
            NOTIFICATION_TYPES.GENERAL,
            'general_notification',
            {
              title: 'Weekly Vendor Payment Reminder 💸',
              message: `There are ${entitiesNeedingPayment.length} vendors waiting for their weekly payment.\n\nTotal Amount: ₹${totalAmount.toFixed(2)}\n\nDetails:\n${entitiesSummary}`,
            },
            'Weekly Payout Reminder',
            `You have ${entitiesNeedingPayment.length} vendor payments to process today.`,
            { type: 'vendor_payout_reminder' },
          );
        } catch (notifyErr) {
          logger.error(`[Agenda] Failed to notify admin ${admin._id}:`, notifyErr.message);
        }
      }

      logger.info(
        `[Agenda] Notified ${admins.length} admins about ${entitiesNeedingPayment.length} vendor payments.`,
      );
    } catch (err) {
      logger.error('[Agenda] Error in vendor_payment_reminder job:', err);
      throw err;
    }
  });
};
