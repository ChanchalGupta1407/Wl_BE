const Entity = require('../models/entity');
const User = require('../models/user');
const notificationService = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');

/**
 * Run the vendor payment reminder check.
 * This finds entities with 'Weekly' cashout frequency and a positive balance,
 * then notifies all admins.
 */
const runVendorPaymentReminder = async () => {
    logger.info('[VendorReminder] Running Weekly Vendor Payment Reminder...');

    try {
        // Find entities with 'Weekly' cashout and positive walletBalance
        const entitiesNeedingPayment = await Entity.find({
            cashoutFrequency: 'Weekly',
            walletBalance: { $gt: 0 },
            isDeleted: false
        }).select('name walletBalance');

        if (entitiesNeedingPayment.length === 0) {
            logger.info('[VendorReminder] No entities found needing weekly payment.');
            return { notifiedCount: 0, entitiesCount: 0 };
        }

        // Find all admin users
        const admins = await User.find({ role: 'admin', isDeleted: false }).select('_id email');
        
        if (admins.length === 0) {
            logger.warn('[VendorReminder] No admin users found to receive notifications.');
            return { notifiedCount: 0, entitiesCount: entitiesNeedingPayment.length };
        }

        const entitiesSummary = entitiesNeedingPayment
            .map(e => `${e.name}: ₹${(e.walletBalance / 100).toFixed(2)}`)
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
                    { type: 'vendor_payout_reminder' }
                );
            } catch (notifyErr) {
                logger.error(`[VendorReminder] Failed to notify admin ${admin._id}:`, notifyErr.message);
            }
        }

        logger.info(`[VendorReminder] Notified ${admins.length} admins about ${entitiesNeedingPayment.length} vendor payments.`);
        return { notifiedCount: admins.length, entitiesCount: entitiesNeedingPayment.length };
    } catch (err) {
        logger.error('[VendorReminder] Error in Vendor Payment Reminder Cron:', err);
        throw err;
    }
};

module.exports = { runVendorPaymentReminder };
