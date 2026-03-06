const cron = require('node-cron');
const ActiveSubscription = require('../models/activeSubscription');
const User = require('../models/user');
const Entity = require('../models/entity');
const logger = require('../utils/logger');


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
        for (const sub of expiredSubs) {
            sub.status = 'expired';
            await sub.save();
            modifiedCount++;

            // Clear the reference from the subscriber
            if (sub.subscriberType === 'User') {
                await User.findByIdAndUpdate(sub.subscriber, { activeSubscription: null });
            } else if (sub.subscriberType === 'Entity') {
                await Entity.findByIdAndUpdate(sub.subscriber, { activeSubscription: null });
            }
        }

        if (modifiedCount > 0) {
            logger.info(`Subscription Expiry Cron: Marked ${modifiedCount} subscriptions as expired and cleared references.`);
        }
        return { modifiedCount };
    } catch (error) {
        logger.error('Error in Subscription Expiry Cron:', error);
        throw error;
    }
};

const scheduleSubscriptionExpiryCheck = () => {
    // Run every hour
    cron.schedule('0 * * * *', runSubscriptionExpiryCheck);
};

module.exports = { scheduleSubscriptionExpiryCheck, runSubscriptionExpiryCheck };


