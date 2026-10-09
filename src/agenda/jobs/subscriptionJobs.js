const ActiveSubscription = require('../../models/activeSubscription');
const Plan = require('../../models/plan');
const User = require('../../models/user');
const Entity = require('../../models/entity');
const mongoose = require('mongoose');
const razorpayService = require('../../services/razorpayService');
const emailService = require('../../helper/emailService');
const logger = require('../../utils/logger');
const { finalizeSubscription } = require('../../services/subscriptionFinalizationService');

const MAX_RECOVERY_ATTEMPTS = 3;

const sendAdminAlert = async (subject, details) => {
  try {
    const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.EMAIL_USER;
    if (!adminEmail) return;
    await emailService.sendEmail(adminEmail, `[ALERT] ${subject}`, 'general_notification', {
      title: subject,
      message: typeof details === 'string' ? details : JSON.stringify(details, null, 2),
    });
  } catch (err) {
    logger.error('[Agenda] Failed to send admin alert:', err.message);
  }
};

module.exports = function (agenda) {
  agenda.define('expire_subscription', async (job) => {
    const { subscriptionId } = job.attrs.data || {};
    if (!subscriptionId) return;

    logger.info(`[Agenda] Running expire_subscription for ${subscriptionId}...`);
    try {
      const sub = await ActiveSubscription.findById(subscriptionId);
      if (!sub || sub.status !== 'active') {
        logger.info(`[Agenda] Subscription ${subscriptionId} is not active. Skipping.`);
        return;
      }

      // Recurring auto-debit is owned by Razorpay. Do not expire at endDate —
      // that was killing 1-day plans before the next charge could land.
      const isRazorpayRecurring =
        sub.billingType === 'recurring' &&
        sub.autoRenewEnabled !== false &&
        sub.paymentGatewaySubscriptionId &&
        !['FREE_PLAN', 'FREE_TRIAL', 'ONBOARDING_PAYMENT'].includes(
          sub.paymentGatewaySubscriptionId,
        );
      if (isRazorpayRecurring) {
        logger.info(
          `[Agenda] Skipping expire_subscription for recurring auto-renew ${subscriptionId}.`,
        );
        return;
      }

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        sub.status = 'expired';
        await sub.save({ session });

        if (sub.subscriberType === 'User') {
          await User.findByIdAndUpdate(sub.subscriber, { activeSubscription: null }, { session });
        } else if (sub.subscriberType === 'Entity') {
          await Entity.findByIdAndUpdate(sub.subscriber, { activeSubscription: null }, { session });
        }

        await session.commitTransaction();
        logger.info(`[Agenda] Marked subscription ${subscriptionId} as expired.`);
      } catch (err) {
        await session.abortTransaction();
        logger.error(`[Agenda] Error processing subscription expiry for ${sub._id}:`, err);
      } finally {
        session.endSession();
      }
    } catch (error) {
      logger.error('[Agenda] Error in expire_subscription job:', error);
      throw error;
    }
  });

  agenda.define('subscription_recovery', async (job) => {
    const { subscriptionId } = job.attrs.data || {};
    if (!subscriptionId) return;

    logger.info(`[Agenda] Running subscription recovery for ${subscriptionId}`);
    try {
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const subscription = await ActiveSubscription.findOne({
        _id: subscriptionId,
        status: 'pending_payment',
        $or: [
          { paymentGatewaySubscriptionId: { $exists: true, $nin: [null, '', 'FREE_PLAN'] } },
          { paymentGatewayOrderId: { $exists: true, $nin: [null, ''] } },
        ],
      })
        .populate('plan')
        .populate('subscriber');

      if (!subscription) {
        logger.info(
          `[Agenda] Subscription ${subscriptionId} not found or already processed. Skipping.`,
        );
        return;
      }

      let paymentCaptured = false;
      let paymentDetails = null;
      let currentAttempts = subscription.recoveryAttempts || 0;

      if (currentAttempts >= MAX_RECOVERY_ATTEMPTS) {
        await sendAdminAlert(
          'Subscription Recovery Max Retries Reached - Failed',
          `Subscription ${subscription._id} (User: ${subscription.subscriber?._id || subscription.subscriber}) has exhausted all ${MAX_RECOVERY_ATTEMPTS} recovery attempts. Manual intervention may be required.`,
        );
        return;
      }

      logger.info(
        `[Agenda] Checking stuck subscription: ${subscription._id} (Attempts: ${currentAttempts})`,
      );

      try {
        if (subscription.billingType === 'one_time' && subscription.paymentGatewayOrderId) {
          try {
            const order = await razorpayService.razorpay.orders.fetchPayments(
              subscription.paymentGatewayOrderId,
            );
            const capturedPayment = order.items?.find((p) => p.status === 'captured');
            if (capturedPayment) {
              paymentCaptured = true;
              paymentDetails = capturedPayment;
            }
          } catch (fetchErr) {
            logger.warn(
              `[Agenda] Could not fetch payments for order ${subscription.paymentGatewayOrderId}: ${fetchErr.message}`,
            );
          }
        } else if (subscription.paymentGatewaySubscriptionId) {
          try {
            const rzpSub = await razorpayService.fetchSubscription(
              subscription.paymentGatewaySubscriptionId,
            );
            if (['active', 'authenticated'].includes(rzpSub.status)) {
              paymentCaptured = true;
              paymentDetails = {
                id: rzpSub.payment_id || `recovered_${Date.now()}`,
                amount: (subscription.plan?.planPrice || 0) * 100,
                currency: 'INR',
                method: 'subscription',
                created_at: Math.floor(Date.now() / 1000),
              };
            }
          } catch (fetchErr) {
            logger.warn(
              `[Agenda] Could not fetch subscription ${subscription.paymentGatewaySubscriptionId}: ${fetchErr.message}`,
            );
          }
        }

        if (paymentCaptured && paymentDetails) {
          logger.info(
            `[Agenda] Payment confirmed for subscription ${subscription._id}. Activating...`,
          );
          const session = await mongoose.startSession();
          session.startTransaction();

          try {
            const plan = subscription.plan;
            if (!plan) throw new Error('Plan not found for subscription');

            const paymentDetailsForFinalization = {
              paymentId: paymentDetails.id,
              amount: paymentDetails.amount / 100,
              currency: paymentDetails.currency || 'INR',
              method: paymentDetails.method,
              created_at: new Date(paymentDetails.created_at * 1000),
            };

            await finalizeSubscription({
              subscription,
              plan,
              paymentDetails: paymentDetailsForFinalization,
              session,
            });

            await session.commitTransaction();
            session.endSession();
            logger.info(`[Agenda] ✅ Subscription ${subscription._id} activated successfully.`);
            return;
          } catch (activateErr) {
            await session.abortTransaction();
            session.endSession();
            logger.error(
              `[Agenda] Failed to activate subscription ${subscription._id}: ${activateErr.message}`,
            );
          }
        } else if (subscription.createdAt < twentyFourHoursAgo) {
          await ActiveSubscription.updateOne(
            { _id: subscription._id },
            {
              $set: { status: 'failed_payment', lastRecoveryAttempt: new Date() },
              $inc: { recoveryAttempts: 1 },
            },
          );
          logger.info(
            `[Agenda] ⏰ Subscription ${subscription._id} marked as failed_payment (>24h without payment).`,
          );
          return;
        }

        // If not captured and not >24h, increment attempts and reschedule
        await ActiveSubscription.updateOne(
          { _id: subscription._id },
          { $set: { lastRecoveryAttempt: new Date() }, $inc: { recoveryAttempts: 1 } },
        );

        if (currentAttempts + 1 < MAX_RECOVERY_ATTEMPTS) {
          agenda.schedule('in 15 minutes', 'subscription_recovery', {
            subscriptionId: subscription._id,
          });
          logger.info(`[Agenda] Rescheduled recovery for ${subscription._id} in 15 minutes.`);
        }
      } catch (subErr) {
        logger.error(`[Agenda] Error processing subscription ${subscription._id}:`, subErr.message);
        await ActiveSubscription.updateOne(
          { _id: subscription._id },
          { $set: { lastRecoveryAttempt: new Date() }, $inc: { recoveryAttempts: 1 } },
        ).catch(() => {});

        if (currentAttempts + 1 < MAX_RECOVERY_ATTEMPTS) {
          agenda.schedule('in 15 minutes', 'subscription_recovery', {
            subscriptionId: subscription._id,
          });
        }
      }
    } catch (error) {
      logger.error('[Agenda] Fatal error in subscription recovery job:', error);
    }
  });
};
