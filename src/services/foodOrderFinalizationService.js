const mongoose = require('mongoose');
const FoodOrder = require('../models/FoodOrder');
const Entity = require('../models/entity');
const razorpayService = require('./razorpayService');
const logger = require('../utils/logger');
const { notifyFoodOrderPlaced } = require('../helper/notificationHelper');
const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
const { calculateCommission, applyCommissionAndCreditEntity } = require('./commissionService');

/**
 * Shared service to finalize a Food Order transaction.
 * Can be called by Controllers, Webhooks, or Cron jobs.
 *
 * @param {String} identifier - The mongoose ID of the FoodOrder OR the Razorpay order ID
 * @param {Object} options { paymentId, signature, isFreeBooking, skipSignatureValidation }
 * @returns {Object} { success, order, reason }
 */
const finalizeFoodOrderTransaction = async (identifier, options = {}) => {
  const { paymentId, signature, isFreeBooking, skipSignatureValidation } = options;

  let order;
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    order = await FoodOrder.findById(identifier);
  } else {
    // If identifier is a razorpay order ID, it is stored in paymentId before it is verified
    order = await FoodOrder.findOne({ paymentId: identifier });
  }

  if (!order) {
    return { success: false, reason: 'Food order not found' };
  }

  if (order.paymentStatus === 'PAID') {
    return { success: true, isDuplicate: true, order };
  }

  if (!isFreeBooking && !skipSignatureValidation && paymentId && signature) {
    // We expect the identifier to be the razorpay order_id if it's not a valid ObjectId,
    // or we can just use order.paymentId if it stored the order_id originally.
    const razorpayOrderId = mongoose.Types.ObjectId.isValid(identifier)
      ? order.paymentId
      : identifier;
    const isValid = razorpayService.verifyPaymentSignature(razorpayOrderId, paymentId, signature);
    if (!isValid) {
      return { success: false, reason: 'Invalid payment signature.' };
    }
  }

  if (!isFreeBooking && paymentId) {
    try {
      let payment = await razorpayService.fetchPayment(paymentId);

      if (payment.status === 'authorized') {
        logger.info(
          `[FoodOrderFinalizationService] Payment ${paymentId} is authorized. Attempting to capture.`,
        );
        try {
          payment = await razorpayService.capturePayment(
            paymentId,
            payment.amount / 100,
            payment.currency,
          );
        } catch (captureErr) {
          logger.error(
            `[FoodOrderFinalizationService] Failed to capture authorized payment ${paymentId}: ${captureErr.message}`,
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

  order.paymentStatus = 'PAID';
  order.paymentId = paymentId || 'FREE_ORDER';

  // Now deduct credits if this was a partial payment
  if (order.creditsUsed > 0 && order.paymentMethod === 'partial') {
    await deductCreditPointsFIFO(order.customer, order.creditsUsed, order._id, 'FoodOrder');
  }

  await order.save();

  // ─── Commission Engine ──────────────────────────────────────────────────
  const totalAmountPaise = Math.round((order.totalAmount || 0) * 100);
  const discountAmountPaise = Math.round((order.discountAmount || 0) * 100);

  try {
    const commissionResult = await calculateCommission({
      entityId: order.entity,
      systemType: 'FoodOrder',
      grossAmount: totalAmountPaise,
      discountAmount: discountAmountPaise,
      pgFee: 0,
    });

    await applyCommissionAndCreditEntity({
      sourceType: 'FoodOrder',
      sourceId: order._id,
      paymentTransactionId: null,
      entityId: order.entity,
      commissionResult,
      grossAmount: totalAmountPaise,
      isSubsidyPayment: false,
      skipReason: commissionResult.skipReason,
      session: null, // FoodOrder finalization runs outside a transaction — best-effort
    });
  } catch (commissionErr) {
    // Commission failure is non-fatal: log and continue. The order is already paid.
    // A reconciliation job can catch and fix missed records.
    logger.error(
      `[FoodOrderFinalizationService] Commission calculation failed for order ${order._id}: ${commissionErr.message}`,
    );
  }
  // ──────────────────────────────────────────────────────────────────────

  const populated = await FoodOrder.findById(order._id)
    .populate('customer', 'name email')
    .populate('entity', 'name');

  // Trigger Entity Owner Notification
  try {
    const entityDoc = await Entity.findById(order.entity).populate('owner', '_id name');
    const ownerId = entityDoc?.owner?._id || entityDoc?.owner;
    if (ownerId) {
      await notifyFoodOrderPlaced(ownerId, {
        orderId: populated._id,
        orderNumber: populated.orderNumber,
        customerName: populated.customer?.name || 'Customer',
        entityName: entityDoc?.name || 'Workspace',
        itemCount: populated.items.length,
        totalAmount: populated.finalAmount,
      });
    }
  } catch (notifErr) {
    logger.error('Food order notification error (post-payment): %O', notifErr);
  }

  return { success: true, isDuplicate: false, order: populated };
};

module.exports = { finalizeFoodOrderTransaction };
