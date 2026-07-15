const ActiveSubscription = require('../models/activeSubscription');
const User = require('../models/user');
const Entity = require('../models/entity');
const logger = require('../utils/logger');
const mongoose = require('mongoose');

const runSubscriptionExpiryCheck = async () => {
  logger.info('Running Subscription Expiry Check...');
  try {
    const now = new Date();
    // Find active subscriptions where endDate has passed
    const expiredSubs = await ActiveSubscription.find({
      status: 'active',
      endDate: { $lt: now },
    });

    let modifiedCount = 0;
    let skippedCount = 0;

    for (const sub of expiredSubs) {
      // Idempotency check: Atomically verify it hasn't been processed
      const lockedSub = await ActiveSubscription.findOneAndUpdate(
        { _id: sub._id, processing_cron: { $ne: true } },
        { $set: { processing_cron: true } },
        { new: true },
      );

      if (!lockedSub) {
        skippedCount++;
        continue;
      }

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        lockedSub.status = 'expired';
        await lockedSub.save({ session });

        // Clear the reference from the subscriber
        if (lockedSub.subscriberType === 'User') {
          await User.findByIdAndUpdate(
            lockedSub.subscriber,
            { activeSubscription: null },
            { session },
          );
        } else if (lockedSub.subscriberType === 'Entity') {
          await Entity.findByIdAndUpdate(
            lockedSub.subscriber,
            { activeSubscription: null },
            { session },
          );
        }

        // Unset the processing lock
        await ActiveSubscription.updateOne(
          { _id: lockedSub._id },
          { $unset: { processing_cron: '' } },
          { session },
        );

        await session.commitTransaction();
        modifiedCount++;
      } catch (err) {
        await session.abortTransaction();
        logger.error(`Error processing subscription expiry for ${lockedSub._id}:`, err);
        // Safely unlock outside the aborted transaction
        await ActiveSubscription.updateOne(
          { _id: lockedSub._id },
          { $unset: { processing_cron: '' } },
        ).catch(() => {});
      } finally {
        session.endSession();
      }
    }

    if (modifiedCount > 0 || skippedCount > 0) {
      logger.info(
        `Subscription Expiry Cron: Marked ${modifiedCount} subscriptions as expired and cleared references. Skipped: ${skippedCount}.`,
      );
    }
    return { modifiedCount };
  } catch (error) {
    logger.error('Error in Subscription Expiry Cron:', error);
    throw error;
  }
};

module.exports = { runSubscriptionExpiryCheck };
