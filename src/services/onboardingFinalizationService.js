const mongoose = require('mongoose');
const Entity = require('../models/entity');
const razorpayService = require('./razorpayService');
const logger = require('../utils/logger');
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
    const lowerDur = (dur || '').toLowerCase();
    
    if (lowerDur === 'day') d.setDate(d.getDate() + 1);
    else if (lowerDur === 'week') d.setDate(d.getDate() + 7);
    else if (lowerDur === 'month' || lowerDur === '1_month') d.setMonth(d.getMonth() + 1);
    else if (lowerDur === 'year' || lowerDur === '1_year') d.setFullYear(d.getFullYear() + 1);
    else {
      const match = lowerDur.match(/^(\d+)_([a-z]+)s?$/);
      if (match) {
        const num = parseInt(match[1], 10);
        const unit = match[2];
        if (unit.includes('day')) d.setDate(d.getDate() + num);
        else if (unit.includes('week')) d.setDate(d.getDate() + (num * 7));
        else if (unit.includes('month')) d.setMonth(d.getMonth() + num);
        else if (unit.includes('year')) d.setFullYear(d.getFullYear() + num);
      } else {
        // Default fallback
        d.setMonth(d.getMonth() + 1);
      }
    }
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

module.exports = { finalizeOnboardingPayment };
