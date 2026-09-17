const razorpayService = require('./razorpayService');
const { restoreRedeemedCredits } = require('../helper/creditPointHelpers');
const { creditsToInr } = require('../config/creditConfig');
const logger = require('../utils/logger');

// Razorpay refunds are created at the default `normal` speed, which settles in 5-7
// business days. Surface that to the customer rather than leaving them guessing.
const REFUND_TIMELINE = '5-7 business days';

/**
 * Resolve the Razorpay payment id to refund against.
 *
 * FoodOrder.paymentId is overloaded: it holds the Razorpay *order* id (order_…) between
 * placement and verification, and is overwritten with the *payment* id (pay_…) once the
 * payment is captured. Orders finalized through the webhook take the same path. If we are
 * still looking at an order id, resolve the captured payment the same way the wallet
 * recovery job does (src/agenda/jobs/paymentJobs.js).
 *
 * @returns {Promise<string|null>} a refundable payment id, or null if there is nothing to refund
 */
const resolvePaymentId = async (order) => {
  const stored = order.paymentId;

  if (!stored || stored === 'FREE_ORDER' || stored === 'CREDIT_ONLY') return null;
  if (stored.startsWith('pay_')) return stored;

  if (stored.startsWith('order_')) {
    const payments = await razorpayService.fetchOrderPayments(stored);
    const captured = (payments?.items || []).find((p) => p.status === 'captured');
    return captured?.id || null;
  }

  // Unrecognised shape — treat it as refundable and let Razorpay reject it, so the
  // failure is visible in refundStatus rather than silently skipped.
  return stored;
};

/**
 * Refunds a food order that is being cancelled or rejected.
 *
 * Ordering matters: the order is marked `pending` and saved *before* the gateway is
 * called. Previously the refund fired first and the save could throw afterwards, which
 * left money refunded at Razorpay with nothing recorded against the order.
 *
 * Mutates and saves `order`. Never throws for gateway failures — those land in
 * `refundStatus: 'failed'` for manual intervention.
 *
 * @param {import('mongoose').Document} order - a FoodOrder document
 * @param {object} [options]
 * @param {string} [options.reason]
 * @param {'customer'|'entity'} [options.cancelledBy]
 * @returns {Promise<{ creditsRestored: number, gatewayAmount: number, refundId: string|null,
 *                     refundStatus: string, totalRefunded: number }>}
 */
const refundFoodOrder = async (order, options = {}) => {
  const { reason = '', cancelledBy = 'customer', refundMode = 'original', refundPercentage = 100 } = options;

  const result = {
    creditsRestored: 0,
    gatewayAmount: 0,
    refundId: null,
    refundStatus: 'none',
    totalRefunded: 0,
  };

  const hasGatewayPortion = order.paymentStatus === 'PAID' && order.finalAmount > 0;
  const hasCreditPortion = order.creditsUsed > 0;

  // Nothing was ever collected (unpaid order) — still persist the caller's status change.
  if (!hasGatewayPortion && !hasCreditPortion) {
    order.refundStatus = 'none';
    await order.save();
    return result;
  }

  // 1. Claim the refund before touching the gateway, so a later throw cannot lose it.
  order.refundStatus = 'pending';
  order.refundInitiatedAt = new Date();
  await order.save();

  // 2. Credits go back onto their original lots, keeping their original expiry dates.
  if (hasCreditPortion) {
    try {
      result.creditsRestored = await restoreRedeemedCredits(order.customer, order._id, {
        reason: `Food order ${order.orderNumber} cancelled - credits returned`,
        onModel: 'FoodOrder',
      });
      // refundAmount is INR; creditsRestored is points — convert before summing
      order.refundAmount = (order.refundAmount || 0) + creditsToInr(result.creditsRestored);
      order.refundStatus = 'processed';
    } catch (creditErr) {
      logger.error(
        `[REFUND] Credit restore failed for food order ${order.orderNumber}: %O`,
        creditErr,
      );
      order.refundStatus = 'failed';
    }
  }

  // 3. Money paid through Razorpay goes back to the original payment method or wallet credits
  if (hasGatewayPortion) {
    const refundableGatewayAmount = Math.round(order.finalAmount * (refundPercentage / 100));

    if (refundableGatewayAmount > 0) {
      if (refundMode === 'credits') {
        try {
          const { inrToCredits } = require('../config/creditConfig');
          const CreditPoint = require('../models/creditpoint');
          const pointsForGateway = inrToCredits(refundableGatewayAmount);
          const expiryDate = new Date();
          expiryDate.setDate(expiryDate.getDate() + 90);

        await CreditPoint.create({
          userId: order.customer,
          points: pointsForGateway,
          amount: refundableGatewayAmount,
          redeemedPoints: 0,
          source: 'CANCELLATION_REFUND',
          sourceId: order._id,
          status: 'ACTIVE',
          expiryDate,
          remarks: `Refund for cancelled food order ${order.orderNumber}`,
        });

          result.creditsRestored += pointsForGateway;
          result.gatewayAmount = refundableGatewayAmount;
          order.refundAmount = (order.refundAmount || 0) + refundableGatewayAmount;
          order.refundStatus = 'processed';
          order.paymentStatus = 'REFUNDED';
          logger.info(`[REFUND] Credits refund processed for order ${order.orderNumber}: ${pointsForGateway} pts`);
        } catch (creditsErr) {
          logger.error(`[REFUND] Credits refund failed for order ${order.orderNumber}: %O`, creditsErr);
          order.refundStatus = 'failed';
        }
      } else {
        try {
          const paymentId = await resolvePaymentId(order);

          if (!paymentId) {
            logger.warn(
              `[REFUND] Food order ${order.orderNumber} is PAID but has no refundable Razorpay payment (paymentId=${order.paymentId}). Skipping gateway refund.`,
            );
          } else {
            logger.info(`[REFUND] Attempting Razorpay refund for order ${order.orderNumber} amount ${refundableGatewayAmount}`);
            const refund = await razorpayService.createRefund(paymentId, refundableGatewayAmount, {
              reason:
                reason || `Order ${cancelledBy === 'entity' ? 'rejected by restaurant' : 'cancelled'}`,
              orderNumber: order.orderNumber,
            });

            result.gatewayAmount = refundableGatewayAmount;
            result.refundId = refund?.id || null;

            order.refundId = result.refundId;
            order.refundAmount = (order.refundAmount || 0) + refundableGatewayAmount;
            order.refundStatus = 'processed';
            order.paymentStatus = 'REFUNDED';
            logger.info(`[REFUND] Razorpay refund processed: ${result.refundId}`);
          }
        } catch (refundErr) {
          logger.error(`[REFUND] Razorpay refund failed for order ${order.orderNumber}: %O`, refundErr);
          // Do not block the cancellation — flag it for manual intervention instead.
          order.refundStatus = 'failed';
        }
      }
    } else if (refundPercentage === 0) {
      order.paymentStatus = 'REFUNDED'; // Mark as handled if no refund amount
    }
  }

  await order.save();

  // Revoke any completion credits if order was refunded
  if (order.refundStatus === 'processed' || order.paymentStatus === 'REFUNDED') {
    const { revokeEarnedCredits } = require('./creditRewardService');
    await revokeEarnedCredits(
      order.customer,
      order._id,
      `Food order ${order.orderNumber} refunded — cashback reversed`,
    );
  }

  result.refundStatus = order.refundStatus;
  result.totalRefunded = creditsToInr(result.creditsRestored) + result.gatewayAmount;
  return result;
};

module.exports = { refundFoodOrder, REFUND_TIMELINE };
