const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const notificationService = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');
const { formatDateIST } = require('../utils/dateFormatters');

// Schedule: Run every day at 9:00 AM

const runCreditExpiryCheck = async () => {
  logger.info('Running Credit Point Expiry Check...');

  try {
    const now = new Date();
    const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    // Find active credits expiring in the next 24 hours that haven't been notified
    // Exclude 'entity_manager' role as their credits should never expire
    const expiringCredits = await CreditPoint.find({
      status: 'ACTIVE',
      points: { $gt: 0 },
      expiryDate: {
        $gte: now,
        $lte: next24Hours,
      },
      expiryWarningSent: false,
    }).populate({
      path: 'userId',
      match: { role: { $ne: 'entity_manager' } },
    });

    // Filter out entries where the user didn't match the criteria (i.e., was an entity_manager)
    const filteredExpiringCredits = expiringCredits.filter((credit) => credit.userId);

    logger.info(
      `Found ${filteredExpiringCredits.length} expiring credit entries (excluding entities).`,
    );

    for (const credit of filteredExpiringCredits) {
      if (!credit.userId) continue;

      try {
        await notificationService.createAndQueueNotification(
          credit.userId._id,
          NOTIFICATION_TYPES.CREDIT_EXPIRY || 'CREDIT_EXPIRY', // Ensure this type exists or fallback
          'credit_expiry_warning', // Template name (needs to be created if not exists)
          { points: credit.points, expiryDate: formatDateIST(credit.expiryDate) },
          'Credits Expiring Soon! ⏳',
          `Your ${credit.points} credit points will expire on ${formatDateIST(credit.expiryDate)}. Use them now!`,
          { creditId: credit._id.toString() },
          null, // Booking ID
        );

        // Mark as notified
        credit.expiryWarningSent = true;
        await credit.save();
      } catch (notificationError) {
        logger.error(
          `Failed to send expiry notification for credit ${credit._id}:`,
          notificationError,
        );
      }
    }

    const entityManagers = await User.find({ role: 'entity_manager' }).select('_id');
    const entityManagerIds = entityManagers.map((em) => em._id);

    const expiredCredits = await CreditPoint.find({
      status: 'ACTIVE',
      points: { $gt: 0 },
      expiryDate: { $lt: now },
      userId: { $nin: entityManagerIds },
    });

    let expiredCount = 0;
    let skippedExpiredCount = 0;

    for (const credit of expiredCredits) {
      // Idempotency check: Atomically verify it hasn't been processed
      const lockedCredit = await CreditPoint.findOneAndUpdate(
        { _id: credit._id, processing_cron: { $ne: true } },
        { $set: { processing_cron: true } },
        { new: true },
      );

      if (!lockedCredit) {
        skippedExpiredCount++;
        continue;
      }

      try {
        lockedCredit.status = 'EXPIRED';
        await lockedCredit.save();
        expiredCount++;
      } catch (err) {
        logger.error(`Error processing expiry for credit ${lockedCredit._id}:`, err);
      } finally {
        await CreditPoint.updateOne(
          { _id: lockedCredit._id },
          { $unset: { processing_cron: '' } },
        ).catch(() => {});
      }
    }

    if (expiredCount > 0 || skippedExpiredCount > 0) {
      logger.info(
        `Marked ${expiredCount} credit entries as EXPIRED. Skipped: ${skippedExpiredCount}.`,
      );
    }
    return {
      expiringCount: filteredExpiringCredits.length,
      expiredCount,
    };
  } catch (err) {
    logger.error('Error in Credit Point Expiry Cron:', err);
    throw err;
  }
};

module.exports = { runCreditExpiryCheck };
