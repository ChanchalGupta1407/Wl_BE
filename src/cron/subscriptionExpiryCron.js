const cron = require('node-cron');
const ActiveSubscription = require('../models/activeSubscription');
const logger = require('../utils/logger');


const runSubscriptionExpiryCheck = async () => {
    logger.info('Running Subscription Expiry Check...');
    try {
        const now = new Date();
        // Find active subscriptions where endDate has passed
        // We only target 'active' status to avoid re-processing cancelled ones
        const result = await ActiveSubscription.updateMany(
            {
                status: 'active',
                endDate: { $lt: now },
            },
            { $set: { status: 'expired' } }
        );
        if (result.modifiedCount > 0) {
            logger.info(`Subscription Expiry Cron: Marked ${result.modifiedCount} subscriptions as expired.`);
        }
        return result;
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


