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
const { creditsToInr } = require('../config/creditConfig');

/**
 * Calculates the end date for a subscription based on the plan's period.
 * Supports standard periods ('month', 'year', 'week', 'day') and
 * multi-month custom durations in "N months" format (e.g. "3 months", "12 months").
 */
const calculateEndDate = (now, period) => {
  const endDate = new Date(now);

  // Handle "N months" format from custom pricingOptions (e.g. "3 months", "12 months")
  if (typeof period === 'string') {
    const multiMonthMatch = period.match(/^(\d+)\s*months?$/i);
    if (multiMonthMatch) {
      const numMonths = parseInt(multiMonthMatch[1], 10);
      endDate.setMonth(now.getMonth() + numMonths);
      return endDate;
    }
  }

  if (period === 'month') endDate.setMonth(now.getMonth() + 1);
  else if (period === 'year') endDate.setFullYear(now.getFullYear() + 1);
  else if (period === 'week') endDate.setDate(now.getDate() + 7);
  else if (period === 'day') endDate.setDate(now.getDate() + 1);
  else endDate.setDate(now.getDate() + 30); // Default 30 days
  return endDate;
};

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

  // Resolve the correct end date:
  // 1. If the subscription has a pricingOptionId, find the matching option and use its duration
  // 2. If the plan was given a _customExpiryDate (set by caller), use that
  // 3. Otherwise fall back to the base plan.period
  let endDate;

  if (subscription.pricingOptionId && plan.pricingOptions && plan.pricingOptions.length > 0) {
    const matchedOption = plan.pricingOptions.find(
      (opt) => String(opt._id) === String(subscription.pricingOptionId)
    );
    if (matchedOption) {
      if (matchedOption.expiryDate) {
        // Fixed calendar expiry (e.g. set by admin)
        endDate = new Date(matchedOption.expiryDate);
      } else if (matchedOption.duration) {
        // Duration string like "2_month", "3_month", "6", "12 months" — parseInt handles all formats
        const months = parseInt(matchedOption.duration, 10);
        if (!isNaN(months) && months > 0) {
          endDate = new Date(now);
          endDate.setMonth(now.getMonth() + months);
        }
      }
    }
  }

  if (!endDate) {
    // Fall back to _customExpiryDate set on plan object by caller, or plan.period
    endDate = plan._customExpiryDate
      ? new Date(plan._customExpiryDate)
      : calculateEndDate(now, plan.period);
  }

  subscription.status = 'active';
  subscription.startDate = now;
  subscription.endDate = endDate;
  subscription.nextBillingDate = endDate;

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

  // Schedule point-in-time expiry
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

  return subscription;
};

module.exports = { finalizeSubscription, calculateEndDate };
