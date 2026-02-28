const cron = require('node-cron');
const ActiveSubscription = require('../models/activeSubscription');
const Plan = require('../models/plan');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const mongoose = require('mongoose');
const razorpayService = require('../services/razorpayService');
const { sendEmail } = require('../helper/emailService');

/**
 * Subscription Recovery Cron
 * 
 * Finds ActiveSubscription records stuck in 'pending_payment' status
 * where money may have been captured by Razorpay but the verification
 * endpoint failed. Auto-activates if payment is confirmed, or marks
 * as failed after 24 hours.
 */
const runSubscriptionRecovery = async () => {
    console.log('[SubscriptionRecovery] Running subscription recovery cron...');

    try {
        const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

        // Find stuck subscriptions (pending_payment for >30 minutes)
        const stuckSubscriptions = await ActiveSubscription.find({
            status: 'pending_payment',
            createdAt: { $lt: thirtyMinAgo },
            $or: [
                { paymentGatewaySubscriptionId: { $exists: true, $ne: null, $nin: ['', 'FREE_PLAN'] } },
                { paymentGatewayOrderId: { $exists: true, $ne: null, $ne: '' } },
            ],
        })
            .populate('plan')
            .populate('subscriber')
            .limit(20);

        if (stuckSubscriptions.length === 0) {
            console.log('[SubscriptionRecovery] No stuck subscriptions found.');
            return { activated: 0, failed: 0, skipped: 0 };
        }

        console.log(`[SubscriptionRecovery] Found ${stuckSubscriptions.length} stuck subscriptions.`);

        let activated = 0;
        let failed = 0;
        let skipped = 0;

        for (const subscription of stuckSubscriptions) {
            try {
                let paymentCaptured = false;
                let paymentDetails = null;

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
                        console.warn(`[SubscriptionRecovery] Could not fetch order ${subscription.paymentGatewayOrderId}: ${fetchErr.message}`);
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
                        console.warn(`[SubscriptionRecovery] Could not fetch subscription ${subscription.paymentGatewaySubscriptionId}: ${fetchErr.message}`);
                        skipped++;
                        continue;
                    }
                } else {
                    skipped++;
                    continue;
                }

                if (paymentCaptured && paymentDetails) {
                    // Auto-activate the subscription
                    console.log(`[SubscriptionRecovery] Payment confirmed for subscription ${subscription._id}. Activating...`);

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

                        activated++;
                        console.log(`[SubscriptionRecovery] ✅ Subscription ${subscription._id} activated successfully.`);

                        // Send activation email
                        try {
                            let subscriberEmail;
                            if (subscription.subscriberType === 'User') {
                                const user = await User.findById(subscription.subscriber);
                                subscriberEmail = user?.email;
                            } else if (subscription.subscriberType === 'Entity') {
                                const entity = await Entity.findById(subscription.subscriber);
                                subscriberEmail = entity?.contactPersonEmail || entity?.email;
                            }

                            if (subscriberEmail) {
                                await sendEmail(
                                    subscriberEmail,
                                    'Subscription Activated',
                                    'subscriptionPlanChange',
                                    {
                                        planName: plan?.name || 'Subscription',
                                        year: new Date().getFullYear(),
                                        logo: process.env.LOGO_URL,
                                        roundLogo: process.env.ROUND_LOGO,
                                    }
                                );
                            }
                        } catch (emailErr) {
                            console.error('[SubscriptionRecovery] Failed to send activation email:', emailErr.message);
                        }
                    } catch (activateErr) {
                        await session.abortTransaction();
                        session.endSession();
                        console.error(`[SubscriptionRecovery] Failed to activate subscription ${subscription._id}:`, activateErr.message);
                        skipped++;
                    }
                } else if (subscription.createdAt < twentyFourHoursAgo) {
                    // No payment after 24 hours — mark as failed
                    subscription.status = 'failed_payment';
                    await subscription.save();
                    failed++;
                    console.log(`[SubscriptionRecovery] ⏰ Subscription ${subscription._id} marked as failed_payment (>24h without payment).`);
                } else {
                    // Still within 24h window, skip for now
                    skipped++;
                }
            } catch (subErr) {
                console.error(`[SubscriptionRecovery] Error processing subscription ${subscription._id}:`, subErr.message);
                skipped++;
            }
        }

        console.log(`[SubscriptionRecovery] Complete. Activated: ${activated}, Failed: ${failed}, Skipped: ${skipped}`);
        return { activated, failed, skipped };
    } catch (error) {
        console.error('[SubscriptionRecovery] Fatal error in subscription recovery cron:', error);
        throw error;
    }
};

const scheduleSubscriptionRecovery = () => {
    // Run every 10 minutes
    cron.schedule('*/10 * * * *', runSubscriptionRecovery);
    console.log('[SubscriptionRecovery] Scheduled subscription recovery cron (every 10 minutes)');
};

module.exports = { scheduleSubscriptionRecovery, runSubscriptionRecovery };
