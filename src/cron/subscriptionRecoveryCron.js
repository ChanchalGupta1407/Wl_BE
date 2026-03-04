const cron = require('node-cron');
const ActiveSubscription = require('../models/activeSubscription');
const Plan = require('../models/plan');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const mongoose = require('mongoose');
const razorpayService = require('../services/razorpayService');
const emailService = require('../helper/emailService');
const logger = require('../utils/logger');
const { formatDateIST } = require('../utils/dateFormatters');

const MAX_RECOVERY_ATTEMPTS = 3;

const sendAdminAlert = async (subject, details) => {
    try {
        const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.EMAIL_USER;
        if (!adminEmail) return;
        await emailService.sendEmail(
            adminEmail,
            `[ALERT] ${subject}`,
            'general_notification',
            {
                title: subject,
                message: typeof details === 'string' ? details : JSON.stringify(details, null, 2),
            }
        );
    } catch (err) {
        logger.error('[SubscriptionRecovery] Failed to send admin alert:', err.message);
    }
};

/**
 * Subscription Recovery Cron
 * 
 * Finds ActiveSubscription records stuck in 'pending_payment' status
 * where money may have been captured by Razorpay but the verification
 * endpoint failed. Auto-activates if payment is confirmed, or marks
 * as failed after 24 hours.
 */
const runSubscriptionRecovery = async () => {
    logger.info('[SubscriptionRecovery] Running subscription recovery cron...');

    try {
        const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

        // Find stuck subscriptions (pending_payment for >30 minutes)
        const stuckSubscriptions = await ActiveSubscription.find({
            status: 'pending_payment',
            createdAt: { $lt: thirtyMinAgo },
            $or: [
                { paymentGatewaySubscriptionId: { $exists: true, $nin: [null, '', 'FREE_PLAN'] } },
                { paymentGatewayOrderId: { $exists: true, $nin: [null, ''] } },
            ],
            $and: [
                {
                    $or: [
                        { recoveryAttempts: { $exists: false } },
                        { recoveryAttempts: { $lt: MAX_RECOVERY_ATTEMPTS } }
                    ]
                }
            ]
        })
            .populate('plan')
            .populate('subscriber')
            .limit(20);

        if (stuckSubscriptions.length === 0) {
            logger.info('[SubscriptionRecovery] No stuck subscriptions found.');
            return { recovered: 0, failed: 0, skipped: 0 };
        }

        logger.info(`[SubscriptionRecovery] Found ${stuckSubscriptions.length} stuck subscriptions.`);

        let recovered = 0;
        let failed = 0;
        let skipped = 0;

        for (const subscription of stuckSubscriptions) {
            try {
                let paymentCaptured = false;
                let paymentDetails = null;
                let currentAttempts = subscription.recoveryAttempts || 0;

                // Idempotency check: Atomically verify it hasn't been processed by another worker
                const lockedSub = await ActiveSubscription.findOneAndUpdate(
                  { _id: subscription._id, processing_cron: { $ne: true } },
                  { $set: { processing_cron: true } },
                  { new: true }
                );
                
                if (!lockedSub) {
                    logger.info(`[SubscriptionRecovery] Subscription ${subscription._id} already processing by another worker. Skipping.`);
                    skipped++;
                    continue;
                }

                // Check if max attempts reached for this specific subscription
                if (currentAttempts >= MAX_RECOVERY_ATTEMPTS) {
                    // This should ideally be caught by the query, but as a safeguard
                    logger.warn(`[SubscriptionRecovery] Skipping subscription ${subscription._id} due to max recovery attempts (${currentAttempts}).`);
                    await ActiveSubscription.updateOne(
                        { _id: subscription._id },
                        { $unset: { processing_cron: "" } }
                    );
                    skipped++;
                    continue;
                }

                logger.info(`[SubscriptionRecovery] Checking stuck subscription: ${subscription._id} (Attempts: ${currentAttempts})`);

                // Check payment status based on billing type
                if (subscription.billingType === 'one_time' && subscription.paymentGatewayOrderId) {
                    // For one-time payments, check the order's payments
                    try {
                        // Fetch order payments from Razorpay
                        const order = await razorpayService.razorpay.orders.fetchPayments(
                            subscription.paymentGatewayOrderId
                        );
                        const capturedPayment = order.items?.find((p) => p.status === 'captured');
                        if (capturedPayment) {
                            paymentCaptured = true;
                            paymentDetails = capturedPayment;
                        }
                    } catch (fetchErr) {
                        logger.warn(`[SubscriptionRecovery] Could not fetch payments for order ${subscription.paymentGatewayOrderId}: ${fetchErr.message}`);
                        await ActiveSubscription.updateOne(
                            { _id: subscription._id },
                            { 
                                $set: { lastRecoveryAttempt: new Date() },
                                $inc: { recoveryAttempts: 1 },
                                $unset: { processing_cron: "" }
                            }
                        );
                        skipped++;
                        continue;
                    }
                } else if (subscription.paymentGatewaySubscriptionId) {
                    // For recurring subscriptions, check subscription status on Razorpay
                    try {
                        const rzpSub = await razorpayService.fetchSubscription(
                            subscription.paymentGatewaySubscriptionId
                        );
                        if (['active', 'authenticated'].includes(rzpSub.status)) {
                            paymentCaptured = true;
                            // Try to get the latest payment for details
                            paymentDetails = {
                                id: rzpSub.payment_id || `recovered_${Date.now()}`,
                                amount: (subscription.plan?.planPrice || 0) * 100,
                                currency: 'INR',
                                method: 'subscription',
                                created_at: Math.floor(Date.now() / 1000),
                            };
                        }
                    } catch (fetchErr) {
                        logger.warn(`[SubscriptionRecovery] Could not fetch subscription ${subscription.paymentGatewaySubscriptionId}: ${fetchErr.message}`);
                        await ActiveSubscription.updateOne(
                            { _id: subscription._id },
                            { 
                                $set: { lastRecoveryAttempt: new Date() },
                                $inc: { recoveryAttempts: 1 },
                                $unset: { processing_cron: "" }
                            }
                        );
                        skipped++;
                        continue;
                    }
                } else {
                    await ActiveSubscription.updateOne(
                        { _id: subscription._id },
                        { 
                            $set: { lastRecoveryAttempt: new Date() },
                            $inc: { recoveryAttempts: 1 },
                            $unset: { processing_cron: "" }
                        }
                    );
                    skipped++;
                    continue;
                }

                if (paymentCaptured && paymentDetails) {
                    // Auto-activate the subscription
                    logger.info(`[SubscriptionRecovery] Payment confirmed for subscription ${subscription._id}. Activating...`);

                    const session = await mongoose.startSession();
                    session.startTransaction();

                    try {
                        const plan = subscription.plan;
                        if (!plan) {
                            throw new Error('Plan not found for subscription');
                        }

                        const now = new Date();
                        const endDate = new Date(now);
                        if (plan.period === 'month') {
                            endDate.setMonth(now.getMonth() + 1);
                        } else if (plan.period === 'year') {
                            endDate.setFullYear(now.getFullYear() + 1);
                        } else if (plan.period === 'week') {
                            endDate.setDate(now.getDate() + 7);
                        } else if (plan.period === 'day') {
                            endDate.setDate(now.getDate() + 1);
                        } else {
                            endDate.setDate(now.getDate() + 30);
                        }

                        subscription.status = 'active';
                        subscription.startDate = now;
                        subscription.endDate = endDate;
                        subscription.nextBillingDate = endDate;
                        subscription.paymentDetails = {
                            paymentId: paymentDetails.id,
                            amount: paymentDetails.amount / 100,
                            currency: paymentDetails.currency || 'INR',
                            method: paymentDetails.method,
                            created_at: new Date(paymentDetails.created_at * 1000),
                        };
                        subscription.recoveryAttempts = 0; // Reset attempts on success

                        await subscription.save({ session });

                        // Update subscriber's activeSubscription field
                        const subscriberModel = mongoose.model(subscription.subscriberType);
                        const subscriber = await subscriberModel.findById(subscription.subscriber).session(session);
                        if (subscriber) {
                            subscriber.activeSubscription = subscription._id;
                            await subscriber.save({ session });
                        }

                        // Award credit points for professional users
                        if (subscription.subscriberType === 'User') {
                            let pointsToAdd = 0;
                            if (plan.period === 'day') pointsToAdd = 150;
                            else if (plan.period === 'week') pointsToAdd = 450;
                            else if (plan.period === 'month') pointsToAdd = 1250;

                            if (pointsToAdd > 0) {
                                await CreditPoint.create(
                                    [{
                                        userId: subscription.subscriber,
                                        source: 'SUBSCRIPTION',
                                        sourceId: subscription._id,
                                        points: pointsToAdd,
                                        amount: 0,
                                        status: 'ACTIVE',
                                        remarks: `Credits from ${plan.name} (recovered)`,
                                    }],
                                    { session }
                                );
                            }
                        }

                        await session.commitTransaction();
                        session.endSession();

                        recovered++;
                        logger.info(`[SubscriptionRecovery] ✅ Subscription ${subscription._id} activated successfully.`);

                        // Send activation email
                        try {
                            let subscriberEmail;
                            let subscriberName = 'User';
                            if (subscription.subscriberType === 'User') {
                                const user = await User.findById(subscription.subscriber);
                                subscriberEmail = user?.email;
                                subscriberName = user?.name || 'User';
                            } else if (subscription.subscriberType === 'Entity') {
                                const entity = await Entity.findById(subscription.subscriber);
                                subscriberEmail = entity?.contactPersonEmail || entity?.email;
                                subscriberName = entity?.name || 'Entity';
                            }

                            if (subscriberEmail) {
                                await emailService.sendEmail(
                                    subscriberEmail,
                                    'Subscription Activated',
                                    'subscriptionPlanChange', // Using existing template, could be a dedicated success template
                                    {
                                        name: subscriberName,
                                        planName: plan?.name || 'Subscription',
                                        year: new Date().getFullYear(),
                                        logo: process.env.LOGO_URL,
                                        roundLogo: process.env.ROUND_LOGO,
                                        message: `Your payment was successful and your subscription has been activated. It will renew on ${formatDateIST(subscription.endDate)}.`,
                                    }
                                );
                            }
                        } catch (emailErr) {
                            logger.error('[SubscriptionRecovery] Failed to send activation email:', emailErr.message);
                        }
                    } catch (activateErr) {
                        await session.abortTransaction();
                        session.endSession();
                        logger.error(`[SubscriptionRecovery] Failed to activate subscription ${subscription._id}:`, activateErr.message);
                        
                        // Atomically increment without persisting the aborted memory state
                        await ActiveSubscription.updateOne(
                            { _id: subscription._id },
                            { 
                                $inc: { recoveryAttempts: 1 },
                                $set: { lastRecoveryAttempt: new Date() },
                                $unset: { processing_cron: "" }
                            }
                        );
                        skipped++;
                    }
                } else if (subscription.createdAt < twentyFourHoursAgo) {
                    // No payment after 24 hours — mark as failed
                    await ActiveSubscription.updateOne(
                        { _id: subscription._id },
                        { 
                            $set: { status: 'failed_payment', lastRecoveryAttempt: new Date() },
                            $inc: { recoveryAttempts: 1 },
                            $unset: { processing_cron: "" }
                        }
                    );
                    failed++;
                    logger.info(`[SubscriptionRecovery] ⏰ Subscription ${subscription._id} marked as failed_payment (>24h without payment).`);

                    // Send admin alert if this is the last attempt before marking as failed
                    if (currentAttempts + 1 >= MAX_RECOVERY_ATTEMPTS) {
                        await sendAdminAlert(
                            'Subscription Recovery Max Retries Reached - Failed',
                            `Subscription ${subscription._id} (User: ${subscription.subscriber}) has exhausted all ${MAX_RECOVERY_ATTEMPTS} recovery attempts and is now marked as 'failed_payment'. Manual intervention may be required.`
                        );
                    }
                } else {
                    // Still within 24h window, or payment not captured yet, increment attempts and skip for now
                    await ActiveSubscription.updateOne(
                        { _id: subscription._id },
                        { 
                            $set: { lastRecoveryAttempt: new Date() },
                            $inc: { recoveryAttempts: 1 },
                            $unset: { processing_cron: "" }
                        }
                    );
                    skipped++;
                    logger.info(`[SubscriptionRecovery] Subscription ${subscription._id} skipped for now (payment not captured or still within 24h window). Attempts: ${currentAttempts + 1}`);
                }
            } catch (subErr) {
                logger.error(`[SubscriptionRecovery] Error processing subscription ${subscription._id}:`, subErr.message);
                // Increment attempts even for general processing errors
                await ActiveSubscription.updateOne(
                    { _id: subscription._id },
                    { 
                        $set: { lastRecoveryAttempt: new Date() },
                        $inc: { recoveryAttempts: 1 },
                        $unset: { processing_cron: "" }
                    }
                ).catch(() => {});
                skipped++;
            }
        }

        logger.info(`[SubscriptionRecovery] Complete. Recovered: ${recovered}, Failed: ${failed}, Skipped: ${skipped}`);
        return { recovered, failed, skipped };
    } catch (error) {
        logger.error('[SubscriptionRecovery] Fatal error in subscription recovery cron:', error);
        throw error;
    }
};

const scheduleSubscriptionRecovery = () => {
    // Run every 10 minutes
    cron.schedule('*/10 * * * *', runSubscriptionRecovery);
    logger.info('[SubscriptionRecovery] Scheduled subscription recovery cron (every 10 minutes)');
};

module.exports = { scheduleSubscriptionRecovery, runSubscriptionRecovery };
