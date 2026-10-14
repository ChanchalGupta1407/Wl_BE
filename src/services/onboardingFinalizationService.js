const mongoose = require('mongoose');
const Entity = require('../models/entity');
const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const razorpayService = require('./razorpayService');
const logger = require('../utils/logger');
const { finalizeSubscription } = require('./subscriptionFinalizationService');
const { mapRazorpayPaymentEntity } = require('./subscriptionRenewalService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { createAndQueueNotification } = require('../services/notificationService');
const { invalidateEntityCache } = require('../utils/cache');

/**
 * Shared service to finalize an Entity Onboarding Payment.
 * Can be called by Controllers, Webhooks, or Cron jobs.
 *
 * @param {String} identifier - The mongoose ID of the Entity OR the Razorpay order ID
 * @param {Object} options { paymentId, signature, skipSignatureValidation }
 * @returns {Object} { success, entity, reason }
 */
const finalizeOnboardingPayment = async (identifier, options = {}) => {
  const { paymentId, signature, skipSignatureValidation } = options;

  let entity;
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    entity = await Entity.findById(identifier).populate('owner');
  } else {
    // If identifier is a razorpay order ID, it is stored in onboardingPayment.orderId
    entity = await Entity.findOne({ 'onboardingPayment.orderId': identifier }).populate('owner');
  }

  if (!entity) {
    return { success: false, reason: 'Entity not found' };
  }

  // Check if payment is already completed or waived
  if (
    entity.onboardingPayment?.status === 'completed' ||
    entity.onboardingPayment?.status === 'waived'
  ) {
    return { success: true, isDuplicate: true, entity };
  }

  const orderId = entity.onboardingPayment?.orderId;

  if (!skipSignatureValidation && orderId && paymentId && signature) {
    const isSignatureValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isSignatureValid) {
      return { success: false, reason: 'Invalid payment signature' };
    }
  }

  if (paymentId) {
    try {
      let payment = await razorpayService.fetchPayment(paymentId);

      if (payment.status === 'authorized') {
        logger.info(
          `[OnboardingFinalizationService] Payment ${paymentId} is authorized. Attempting to capture.`,
        );
        try {
          payment = await razorpayService.capturePayment(
            paymentId,
            payment.amount / 100,
            payment.currency,
          );
        } catch (captureErr) {
          logger.error(
            `[OnboardingFinalizationService] Failed to capture authorized payment ${paymentId}: ${captureErr.message}`,
          );
        }
      }

      if (payment.status !== 'captured') {
        return {
          success: false,
          reason: `Payment failed - status is ${payment.status}, expected captured. Please contact support.`,
        };
      }
    } catch (err) {
      logger.error('Error fetching Razorpay payment: %O', err);
      return { success: false, reason: 'Could not verify payment status with payment gateway.' };
    }
  }

  const getExpiryDate = (startDate, dur) => {
    const d = new Date(startDate);
    const durStr = (dur || '').toString().toLowerCase().trim();
    
    let num = 1;
    const match = durStr.match(/(\d+)/);
    if (match) {
      num = parseInt(match[0], 10);
    } else if (!isNaN(parseFloat(durStr))) {
      num = parseFloat(durStr);
    }
    
    if (num <= 0) num = 1;

    if (durStr.includes('day')) d.setDate(d.getDate() + num);
    else if (durStr.includes('week')) d.setDate(d.getDate() + (num * 7));
    else if (durStr.includes('year') || durStr.includes('yr')) d.setFullYear(d.getFullYear() + num);
    else d.setMonth(d.getMonth() + num); // Default to months

    return d;
  };

  const startDate = new Date();

  // Update entity onboarding payment status
  entity.onboardingPayment.status = 'completed';
  entity.onboardingPayment.paymentId = paymentId;
  entity.onboardingPayment.paidAt = startDate;
  entity.onboardingPayment.subscriptionStartDate = startDate;
  
  if (entity.onboardingPayment.exactExpiryDate) {
    entity.onboardingPayment.subscriptionExpiryDate = new Date(entity.onboardingPayment.exactExpiryDate);
  } else if (entity.onboardingPayment.duration) {
    entity.onboardingPayment.subscriptionExpiryDate = getExpiryDate(startDate, entity.onboardingPayment.duration);
  }
  await entity.save();
  invalidateEntityCache(entity._id);

  try {
    const {
      syncEntitySubscriptionFromOnboarding,
    } = require('./entityOnboardingSubscriptionService');
    await syncEntitySubscriptionFromOnboarding(entity);
  } catch (syncErr) {
    logger.error('[OnboardingFinalizationService] Subscription sync failed: %O', syncErr);
  }

  // Send notification to entity owner
  if (entity.owner) {
    try {
      const User = require('../models/user');
      await User.findByIdAndUpdate(entity.owner._id, { isNewUser: false });

      await createAndQueueNotification(
        entity.owner._id,
        NOTIFICATION_TYPES.GENERAL,
        'onboarding_payment_completed',
        { entityName: entity.name, amount: entity.onboardingPayment.amount },
        'Onboarding Payment Successful!',
        `Your onboarding payment of ₹${entity.onboardingPayment.amount} for "${entity.name}" has been received.`,
        { entityId: entity._id.toString(), url: '/entity-manager' },
      );
    } catch (notifErr) {
      logger.error('Onboarding payment notification error: %O', notifErr);
    }
  }

  return { success: true, isDuplicate: false, entity };
};

/**
 * Entity onboarding via Razorpay Subscription (auto-renew / auto-debit mandate).
 */
const finalizeRecurringOnboardingPayment = async (entity, { paymentId, razorpay_subscription_id, signature }) => {
  if (!entity?.onboardingPayment?.workleisureSubscriptionId) {
    return { success: false, reason: 'No recurring onboarding session found' };
  }

  const rzpSubId =
    razorpay_subscription_id || entity.onboardingPayment.razorpaySubscriptionId;
  if (!rzpSubId || !paymentId || !signature) {
    return { success: false, reason: 'Missing subscription payment details' };
  }

  const isValid = razorpayService.verifySubscriptionPaymentSignature(
    paymentId,
    rzpSubId,
    signature,
  );
  if (!isValid) {
    return { success: false, reason: 'Invalid payment signature' };
  }

  let payment = await razorpayService.fetchPayment(paymentId);
  if (payment.status === 'authorized') {
    try {
      payment = await razorpayService.capturePayment(
        paymentId,
        payment.amount / 100,
        payment.currency,
      );
    } catch (captureErr) {
      logger.error(
        `[OnboardingFinalizationService] Recurring capture failed for ${paymentId}: ${captureErr.message}`,
      );
    }
  }
  if (payment.status !== 'captured') {
    return { success: false, reason: `Payment not captured (${payment.status})` };
  }

  const subscription = await ActiveSubscription.findById(
    entity.onboardingPayment.workleisureSubscriptionId,
  );
  if (!subscription) {
    return { success: false, reason: 'Pending subscription not found' };
  }

  const plan = await Plan.findById(subscription.plan);
  if (!plan) {
    return { success: false, reason: 'Plan not found' };
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const paymentDetails = mapRazorpayPaymentEntity(payment);
    paymentDetails.signature = signature;
    paymentDetails.subscriptionId = rzpSubId;

    subscription.paymentGatewaySubscriptionId = rzpSubId;
    subscription.billingType = 'recurring';
    subscription.autoRenewEnabled = true;

    await finalizeSubscription({
      subscription,
      plan,
      paymentDetails,
      session,
    });

    try {
      const rzpSub = await razorpayService.fetchSubscription(rzpSubId);
      subscription.razorpaySubscriptionStatus = rzpSub.status;
      await subscription.save({ session });
    } catch (fetchErr) {
      logger.warn(`[OnboardingFinalizationService] fetchSubscription: ${fetchErr.message}`);
    }

    const startDate = new Date();
    entity.onboardingPayment.status = 'completed';
    entity.onboardingPayment.paymentId = paymentId;
    entity.onboardingPayment.paidAt = startDate;
    entity.onboardingPayment.subscriptionStartDate = startDate;
    entity.onboardingPayment.subscriptionExpiryDate = subscription.endDate;
    entity.onboardingPayment.billingType = 'recurring';
    await entity.save({ session });

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  invalidateEntityCache(entity._id);

  if (entity.owner) {
    try {
      const User = require('../models/user');
      await User.findByIdAndUpdate(entity.owner._id || entity.owner, { isNewUser: false });
    } catch (userErr) {
      logger.error('[OnboardingFinalizationService] owner update failed: %O', userErr);
    }
  }

  return { success: true, entity, subscription };
};

module.exports = { finalizeOnboardingPayment, finalizeRecurringOnboardingPayment };
