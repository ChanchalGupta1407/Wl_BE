const cron = require('node-cron');
const CreditPoint = require('../models/creditpoint');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');

// Schedule: Run every day at 9:00 AM

const runCreditExpiryCheck = async () => {
    logger.info('Running Credit Point Expiry Check...');

    try {
      const now = new Date();
      const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      // Find active credits expiring in the next 24 hours that haven't been notified
      const expiringCredits = await CreditPoint.find({
        status: 'ACTIVE',
        points: { $gt: 0 },
        expiryDate: {
          $gte: now,
          $lte: next24Hours,
        },
        expiryWarningSent: false,
      }).populate('userId');

      logger.info(`Found ${expiringCredits.length} expiring credit entries.`);

      for (const credit of expiringCredits) {
        if (!credit.userId) continue;

        try {
          await createAndQueueNotification(
            credit.userId._id,
            NOTIFICATION_TYPES.CREDIT_EXPIRY || 'CREDIT_EXPIRY', // Ensure this type exists or fallback
            'credit_expiry_warning', // Template name (needs to be created if not exists)
            { points: credit.points, expiryDate: credit.expiryDate.toLocaleDateString() },
            'Credits Expiring Soon! ⏳',
            `Your ${credit.points} credit points will expire on ${credit.expiryDate.toLocaleDateString()}. Use them now!`,
            { creditId: credit._id.toString() },
            null // Booking ID
          );

          // Mark as notified
          credit.expiryWarningSent = true;
          await credit.save();
        } catch (notificationError) {
          logger.error(`Failed to send expiry notification for credit ${credit._id}:`, notificationError);
        }
      }

      // Automatically mark past-due credits as EXPIRED
      const expiredUpdateResult = await CreditPoint.updateMany(
        {
          status: 'ACTIVE',
          expiryDate: { $lt: now },
        },
        { $set: { status: 'EXPIRED' } }
      );

      if (expiredUpdateResult.modifiedCount > 0) {
        logger.info(`Marked ${expiredUpdateResult.modifiedCount} credit entries as EXPIRED.`);
      }
      return { expiringCount: expiringCredits.length, expiredCount: expiredUpdateResult.modifiedCount };
    } catch (err) {
      logger.error('Error in Credit Point Expiry Cron:', err);
      throw err;
    }
};

// Schedule: Run every day at 9:00 AM
const scheduleCreditExpiryCheck = () => {
  cron.schedule('0 9 * * *', runCreditExpiryCheck);
};

module.exports = { scheduleCreditExpiryCheck, runCreditExpiryCheck };


