const mongoose = require('mongoose');
const ActiveSubscription = require('../models/activeSubscription');
const Plan = require('../models/plan');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const emailService = require('../helper/emailService');
const logger = require('../utils/logger');
const { formatDateIST } = require('../utils/dateFormatters');
const PaymentTransaction = require('../models/paymentTransaction');
const razorpayService = require('./razorpayService');
const {
  getIncludedCredits,
  getQuotaForPlan: resolvePlanQuota,
} = require('./planRulesService');
const { resolveTrialEndDate } = require('./freeTrialOfferService');
const { resolveActivationEndDate } = require('./subscriptionRenewalService');
const { calculateEndDate } = require('./subscriptionDateUtils');
const { creditsToInr } = require('../config/creditConfig');

/**
 * Awards credit points for professional users based on plan.config.includedCredits.
 */
const awardCreditPoints = async (userId, sourceId, plan, session) => {
  const pointsToAdd = getIncludedCredits(plan);
  if (pointsToAdd <= 0) return;

  const existing = await CreditPoint.findOne({
    userId,
    source: 'SUBSCRIPTION',
    sourceId,
    points: { $gt: 0 },
    status: 'ACTIVE',
  }).session(session);

  if (existing) return;

  await CreditPoint.create(
    [
      {
        userId,
        source: 'SUBSCRIPTION',
        sourceId,
        points: pointsToAdd,
        amount: creditsToInr(pointsToAdd),
        status: 'ACTIVE',
        remarks: `Credits from ${plan.name}`,
      },
    ],
    { session },
  );
};

/**
 * Finalizes the activation of a subscription.
 * Handles dates, statuses, subscriber references, payment histories, and notifications.
 */
const finalizeSubscription = async ({
  subscription,
  plan,
  paymentDetails = null,
  isManual = false,
  session,
}) => {
  const now = new Date();

  const endDate = resolveActivationEndDate({
    subscription,
    plan,
    activationStart: now,
  });

  subscription.status = 'active';
  subscription.startDate = now;
  subscription.endDate = endDate;
  subscription.nextBillingDate = endDate;
  subscription.autoRenewEnabled =
    subscription.billingType === 'recurring' || plan.billingType === 'recurring';

  // Add payment details if provided
  if (paymentDetails) {
    subscription.paymentDetails = paymentDetails;
    subscription.paymentHistory = subscription.paymentHistory || [];
    subscription.paymentHistory.push({
      paymentId: paymentDetails.paymentId,
      amount: paymentDetails.amount,
      currency: paymentDetails.currency,
      method: paymentDetails.method,
      status: 'captured',
      date: paymentDetails.created_at || now,
    });

    // Reset recovery attempts on successful capture
    subscription.recoveryAttempts = 0;

    // Create PaymentTransaction for unified history
    await PaymentTransaction.create(
      [
        {
          orderId: paymentDetails.orderId || `order_sub_${Date.now()}`,
          paymentId: paymentDetails.paymentId,
          amount: paymentDetails.amount,
          finalAmount: paymentDetails.amount,
          currency: paymentDetails.currency,
          status: 'completed',
          type: 'subscription',
          user: subscription.subscriber,
          timestamp: paymentDetails.created_at || now,
        },
      ],
      { session },
    );

    // Persist the last payment so the subscription page can display the real amount paid
    subscription.lastPayment = {
      paymentId: paymentDetails.paymentId,
      amount: paymentDetails.amount,
      date: paymentDetails.created_at || now,
    };
  }

  await subscription.save({ session });

  // Update subscriber's activeSubscription reference
  const subscriberModel = mongoose.model(subscription.subscriberType);
  const subscriber = await subscriberModel.findById(subscription.subscriber).session(session);
  if (subscriber) {
    subscriber.activeSubscription = subscription._id;

    if (subscription.subscriberType === 'Entity') {
      subscriber.onboardingPayment = subscriber.onboardingPayment || {};
      subscriber.onboardingPayment.status = 'completed';
      subscriber.onboardingPayment.plan = plan.name;
      subscriber.onboardingPayment.subscriptionExpiryDate = endDate;

      // Mark the entity owner as no longer a new user
      if (subscriber.owner) {
        await User.findByIdAndUpdate(subscriber.owner, { isNewUser: false }).session(session);
      }
    } else if (subscription.subscriberType === 'User') {
      // Mark the user as no longer a new user
      subscriber.isNewUser = false;
    }

    await subscriber.save({ session });
  }

  // Handle plan upgrades: cancel old subscription
  if (subscription.previousPlan && !isManual) {
    const oldSubscription = await ActiveSubscription.findOne({
      subscriber: subscription.subscriber,
      subscriberType: subscription.subscriberType,
      status: 'active',
      _id: { $ne: subscription._id },
    }).session(session);

    if (oldSubscription) {
      oldSubscription.status = 'upgraded';
      await oldSubscription.save({ session });

      if (
        oldSubscription.paymentGatewaySubscriptionId &&
        oldSubscription.paymentGatewaySubscriptionId !== 'FREE_PLAN'
      ) {
        razorpayService
          .cancelSubscription(oldSubscription.paymentGatewaySubscriptionId)
          .catch((err) => {
            logger.error(
              `[FinalizationService] Failed to cancel old Razorpay subscription ${oldSubscription.paymentGatewaySubscriptionId}: ${err.message}`,
            );
          });
      }
    }
  }

  // Award credits for professional users
  if (subscription.subscriberType === 'User') {
    await awardCreditPoints(subscription.subscriber, subscription._id, plan, session);
  }

  // Determine subscriber details for email
  let subscriberEmail;
  let subscriberName = 'User';
  if (subscriber) {
    if (subscription.subscriberType === 'User') {
      subscriberEmail = subscriber.email;
      subscriberName = subscriber.name;
    } else if (subscription.subscriberType === 'Entity') {
      subscriberEmail = subscriber.contactPersonEmail || subscriber.email;
      subscriberName = subscriber.name;
    } else if (subscription.subscriberType === 'Organisation') {
      subscriberEmail = subscriber.contactEmail || subscriber.email;
      subscriberName = subscriber.companyName || subscriber.name;
    }
  }

  // Fire-and-forget email dispatch
  if (subscriberEmail) {
    emailService
      .sendEmail(subscriberEmail, 'Subscription Activated', 'subscription_notification', {
        title: 'Subscription Activated',
        name: subscriberName || 'User',
        planName: plan.name || 'Subscription',
        year: new Date().getFullYear(),
        logo: process.env.LOGO_URL,
        roundLogo: process.env.ROUND_LOGO,
        message: `Your payment was successful and your subscription has been activated. It will renew on ${formatDateIST(endDate)}.`,
      })
      .catch((err) =>
        logger.error(`[FinalizationService] Failed to send activation email: ${err.message}`),
      );
  }

  // One-time (and free) plans expire at endDate. Recurring plans renew via Razorpay.
  const isRazorpayRecurring =
    (subscription.billingType === 'recurring' || plan.billingType === 'recurring') &&
    subscription.autoRenewEnabled !== false &&
    subscription.paymentGatewaySubscriptionId &&
    !['FREE_PLAN', 'FREE_TRIAL', 'ONBOARDING_PAYMENT'].includes(
      subscription.paymentGatewaySubscriptionId,
    );

  if (!isRazorpayRecurring) {
    try {
      const { agenda } = require('../agenda/agendaManager');
      if (agenda) {
        agenda.schedule(endDate, 'expire_subscription', { subscriptionId: subscription._id });
        logger.info(`[Agenda] Scheduled expire_subscription for ${subscription._id} at ${endDate}`);
      }
    } catch (err) {
      logger.error(
        `[Agenda] Failed to schedule expiry for subscription ${subscription._id}: ${err.message}`,
      );
    }
  }

  return subscription;
};

module.exports = { finalizeSubscription, calculateEndDate };
