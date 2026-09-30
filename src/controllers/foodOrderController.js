const mongoose = require('mongoose');
const FoodOrder = require('../models/FoodOrder');
const Menu = require('../models/Menu');
const Entity = require('../models/entity');
const Booking = require('../models/booking');
const User = require('../models/user');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const razorpayService = require('../services/razorpayService'); // Added razorpayService
const {
  notifyFoodOrderPlaced,
  notifyFoodOrderStatusUpdate,
  notifyFoodOrderCancelled,
} = require('../helper/notificationHelper');
const {
  deductCreditPointsFIFO,
  getAvailableCreditBalance,
  restoreRedeemedCredits,
} = require('../helper/creditPointHelpers');
const {
  creditsToInr,
  maxCreditsRedeemableForAmount,
} = require('../config/creditConfig');
const { refundFoodOrder, REFUND_TIMELINE } = require('../services/foodOrderRefundService');
const { reverseCommissionAndDebitEntity } = require('../services/commissionReversalService');
const logger = require('../utils/logger');

// ─── PLACE ORDER ──────────────────────────────────────────────────────────────

exports.placeOrder = asyncErrorHandler(async (req, res) => {
  const {
    entityId,
    bookingId,
    items,
    orderType,
    specialInstructions,
    paymentMethod,
    creditsToUse = 0,
  } = req.body;
  const userId = req.user.user_id;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: placeOrder | User: ${userId} | Details: Placing food order at entity ${entityId}`,
  );

  // Validate entity
  const entity = await Entity.findById(entityId);
  if (!entity) return error(res, 404, 'Entity not found.');

  // Booking is REQUIRED for food orders
  if (!bookingId) {
    return error(res, 400, 'An active booking is required to place a food order.');
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user_id: userId,
    entity_id: entityId,
    booking_status: 'CONFIRMED',
  });
  if (!booking) {
    return error(res, 400, 'No confirmed booking found for this entity.');
  }

  // Determine if order is scheduled (booking hasn't started yet)
  const now = new Date();
  const isScheduledOrder = booking.starts_at > now;
  const scheduledFor = isScheduledOrder ? booking.starts_at : null;

  // Validate items and calculate totals
  if (!items || !Array.isArray(items) || items.length === 0) {
    return error(res, 400, 'Order must contain at least one item.');
  }

  const menuItemIds = items.map((i) => i.menuItemId);
  const menuItems = await Menu.find({
    _id: { $in: menuItemIds },
    entity: entityId,
    isAvailable: true,
  });

  const menuMap = {};
  menuItems.forEach((mi) => {
    menuMap[mi._id.toString()] = mi;
  });

  // Build order items with price snapshots
  let totalAmount = 0;
  const orderItems = [];

  for (const item of items) {
    const menuItem = menuMap[item.menuItemId];
    if (!menuItem) {
      return error(res, 400, `Menu item ${item.menuItemId} is not available.`);
    }

    let itemPrice = menuItem.price;

    // Check menu scheduling (backend validation)
    const nowHHMM = new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });
    if (menuItem.availableFromTime && menuItem.availableToTime) {
      const { availableFromTime: from, availableToTime: to } = menuItem;
      let isAvailable = false;
      if (from <= to) {
        isAvailable = nowHHMM >= from && nowHHMM <= to;
      } else {
        isAvailable = nowHHMM >= from || nowHHMM <= to;
      }
      if (!isAvailable) {
        return error(res, 400, `${menuItem.name} is not available at this time.`);
      }
    }

    // Calculate customization extras and validate rules
    const customizationEntries = [];
    const itemCustomizations = item.customizations || [];

    // Check for required groups and min/max selections
    for (const group of menuItem.customizations || []) {
      const userSelectedGroup = itemCustomizations.find(
        (c) => c.name === group.name || c.groupName === group.name,
      );
      const selectedCount = userSelectedGroup?.selected?.length || 0;

      if (group.isRequired && selectedCount < (group.minSelections || 1)) {
        return error(
          res,
          400,
          `Please select at least ${group.minSelections || 1} for ${group.name}`,
        );
      }
      if (group.maxSelections && selectedCount > group.maxSelections) {
        return error(res, 400, `Maximum ${group.maxSelections} allowed for ${group.name}`);
      }
    }

    if (itemCustomizations.length > 0) {
      for (const cust of itemCustomizations) {
        const group = menuItem.customizations?.find(
          (g) => g.name === cust.name || g.name === cust.groupName,
        );
        if (group) {
          const selectedOptions = [];
          for (const sel of cust.selected || []) {
            // sel might be a string (label) or an object { label }
            const label = typeof sel === 'string' ? sel : sel.label;
            const opt = group.options.find((o) => o.label === label);
            if (opt) {
              itemPrice += opt.extraPrice;
              selectedOptions.push({ label: opt.label, extraPrice: opt.extraPrice });
            }
          }
          customizationEntries.push({
            groupName: group.name,
            selected: selectedOptions,
          });
        }
      }
    }

    const qty = Math.max(1, parseInt(item.quantity) || 1);
    const subtotal = itemPrice * qty;
    totalAmount += subtotal;

    orderItems.push({
      menuItem: menuItem._id,
      name: menuItem.name,
      price: itemPrice,
      quantity: qty,
      customizations: customizationEntries,
      subtotal,
    });
  }

  // Handle credits — Premium/VIP plans need canUseCreditsForFnB for F&B redemption
  let creditsUsed = 0;
  let finalAmount = totalAmount;

  if (creditsToUse > 0 && (paymentMethod === 'credits' || paymentMethod === 'partial')) {
    const subscriptionService = require('../services/subscriptionService');
    const { hasPlanCapability } = require('../services/planRulesService');
    const activeSub = await subscriptionService.getActiveSubscription(userId, 'User');
    const canUseCreditsForFnB = hasPlanCapability(activeSub?.plan, 'canUseCreditsForFnB');

    if (!canUseCreditsForFnB) {
      return error(
        res,
        403,
        'Your current plan does not allow using credits for food & beverage orders. Upgrade to Premium or VIP.',
      );
    }

    const availableCredits = await getAvailableCreditBalance(userId);
    const maxCreditsForOrder = maxCreditsRedeemableForAmount(totalAmount);
    creditsUsed = Math.min(creditsToUse, availableCredits, maxCreditsForOrder);
    finalAmount = Math.max(
      0,
      Math.round((totalAmount - creditsToInr(creditsUsed)) * 100) / 100,
    );
  }

  // Determine final payment method
  let resolvedPaymentMethod = paymentMethod;
  if (finalAmount === 0) {
    resolvedPaymentMethod = 'credits';
  } else if (creditsUsed > 0 && finalAmount > 0) {
    resolvedPaymentMethod = 'partial';
  }

  // Handle Razorpay Order Creation if taking online payment
  let razorpayOrderDetails = null;
  if (finalAmount > 0 && ['razorpay', 'partial'].includes(resolvedPaymentMethod)) {
    try {
      const rpOrder = await razorpayService.createRazorpayOrder(finalAmount, 'INR');
      razorpayOrderDetails = {
        id: rpOrder.id,
        amount: rpOrder.amount,
        currency: rpOrder.currency,
      };
    } catch (rpErr) {
      logger.error('Failed to create Razorpay Order for Food Order: %O', rpErr);
      return error(res, 500, 'Payment initialization failed. Please try again.');
    }
  }

  // Create the order
  const order = new FoodOrder({
    customer: userId,
    entity: entityId,
    booking: bookingId,
    items: orderItems,
    totalAmount,
    creditsUsed,
    finalAmount,
    status: 'PLACED',
    paymentStatus: finalAmount === 0 ? 'PAID' : 'PENDING',
    paymentMethod: resolvedPaymentMethod,
    paymentId: razorpayOrderDetails ? razorpayOrderDetails.id : null,
    orderType: orderType || 'dine-in',
    specialInstructions: specialInstructions || '',
    scheduledFor,
    isScheduled: isScheduledOrder,
  });

  await order.save();

  // Deduct credits if used AND there is no pending online payment
  // If payment is pending, we deduct credits ONLY after successful verification
  if (creditsUsed > 0 && finalAmount === 0) {
    await deductCreditPointsFIFO(userId, creditsUsed, order._id, 'FoodOrder');
  }

  // If we need a razorpay checkout, stop here and return the order details + RP order
  if (razorpayOrderDetails) {
    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: placeOrder | User: ${userId} | Status: Pending Payment | Details: Food order created, awaiting Razorpay verification.`,
    );
    return res.json({
      success: true,
      statusCode: 201,
      message: 'Order created. Pending payment verification.',
      data: {
        order,
        razorpayOrder: razorpayOrderDetails,
      },
    });
  }

  const populated = await FoodOrder.findById(order._id)
    .populate('customer', 'name email')
    .populate('entity', 'name')
    .populate('booking', 'booking_start_date booking_end_date');

  // Send notification to entity owner
  try {
    const entityDoc = await Entity.findById(entityId).populate('owner', '_id name');
    const ownerId = entityDoc?.owner?._id || entityDoc?.owner;
    if (ownerId) {
      const customer = await User.findById(userId, 'name');
      await notifyFoodOrderPlaced(ownerId, {
        orderId: order._id,
        orderNumber: order.orderNumber,
        customerName: customer?.name || 'Customer',
        entityName: entityDoc?.name || 'Workspace',
        itemCount: orderItems.length,
        totalAmount: order.finalAmount,
        isScheduled: isScheduledOrder,
        scheduledFor,
      });
    }
  } catch (notifErr) {
    console.error('Food order notification error:', notifErr);
  }

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: placeOrder | User: ${userId} | Status: Success | Details: Food order placed successfully (Free / Credits only)`,
  );
  success(res, 201, 'Food order placed successfully', { order: populated });
});

// ─── VERIFY PAYMENT ───────────────────────────────────────────────────────────

exports.verifyFoodOrderPayment = asyncErrorHandler(async (req, res) => {
  const { foodOrderId, orderId, paymentId, signature } = req.body;
  const userId = req.user.user_id;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: verifyFoodOrderPayment | User: ${userId} | Details: Verifying payment for food order ${foodOrderId}`,
  );

  const order = await FoodOrder.findById(foodOrderId);
  if (!order) return error(res, 404, 'Food order not found.');
  if (order.customer.toString() !== userId.toString()) return error(res, 403, 'Unauthorized.');

  // Check if already paid
  if (order.paymentStatus === 'PAID') {
    return success(res, 200, 'Payment already verified.', { order });
  }

  // Verify Signature
  const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
  if (!isValid) {
    logger.warn(`Invalid signature for food order ${foodOrderId}`);
    return error(res, 400, 'Invalid payment signature.');
  }

  // Confirm payment via Razorpay API
  try {
    const payment = await razorpayService.fetchPayment(paymentId);
    if (payment.status !== 'captured') {
      return error(res, 400, 'Payment not captured. Please contact support.');
    }
  } catch (err) {
    logger.error('Error fetching Razorpay payment: %O', err);
    // Wait and don't fail immediately, webhook might catch it later, but for user UX, return err
    return error(res, 500, 'Could not verify payment status with payment gateway.');
  }

  order.paymentStatus = 'PAID';
  order.paymentId = paymentId; // Store actual payment processing ID here

  // Now deduct credits if this was a partial payment
  if (order.creditsUsed > 0 && order.paymentMethod === 'partial') {
    await deductCreditPointsFIFO(userId, order.creditsUsed, order._id, 'FoodOrder');
  }

  await order.save();

  // Populate data for notification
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
    console.error('Food order notification error (post-payment):', notifErr);
  }

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: verifyFoodOrderPayment | User: ${userId} | Status: Success | Details: Payment verified for food order ${foodOrderId}`,
  );
  success(res, 200, 'Payment verified and order confirmed successfully.', { order: populated });
});

// ─── GET ORDER BY ID ──────────────────────────────────────────────────────────

exports.getOrderById = asyncErrorHandler(async (req, res) => {
  const order = await FoodOrder.findById(req.params.id)
    .populate('customer', 'name email contact_no')
    .populate('entity', 'name')
    .populate('booking', 'booking_start_date booking_end_date booking_start_time booking_end_time')
    .populate('items.menuItem', 'image');

  if (!order) return error(res, 404, 'Order not found.');
  success(res, 200, 'Order fetched successfully', { order });
});

// ─── GET ENTITY ORDERS (Entity Manager Dashboard) ─────────────────────────────

exports.getEntityOrders = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { status, page = 1, limit = 20 } = req.query;

  const query = { entity: entityId };
  if (status) query.status = status;

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [orders, total] = await Promise.all([
    FoodOrder.find(query)
      .populate('customer', 'name email contact_no')
      .populate('booking', 'table_no booking_start_time')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit)),
    FoodOrder.countDocuments(query),
  ]);

  // Also get counts by status for dashboard widgets
  const statusCounts = await FoodOrder.aggregate([
    { $match: { entity: new mongoose.Types.ObjectId(entityId) } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const counts = {};
  statusCounts.forEach((s) => {
    counts[s._id] = s.count;
  });

  // Fetch kitchenStatus from Entity
  const entity = await Entity.findById(entityId).select('kitchenStatus');

  success(res, 200, 'Entity orders fetched successfully', {
    orders,
    statusCounts: counts,
    kitchenStatus: entity?.kitchenStatus || 'normal',
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      totalPages: Math.ceil(total / parseInt(limit)),
    },
  });
});

// ─── GET MY ORDERS (Customer) ─────────────────────────────────────────────────

exports.getMyOrders = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { status, page = 1, limit = 10 } = req.query;

  const query = { customer: userId };
  if (status) query.status = status;

  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [orders, total] = await Promise.all([
    FoodOrder.find(query)
      .populate('entity', 'name images')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit)),
    FoodOrder.countDocuments(query),
  ]);

  success(res, 200, 'Your orders fetched successfully', {
    orders,
    pagination: {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      totalPages: Math.ceil(total / parseInt(limit)),
    },
  });
});

// ─── UPDATE ORDER STATUS ──────────────────────────────────────────────────────

exports.updateOrderStatus = asyncErrorHandler(async (req, res) => {
  const { status, estimatedReadyTime } = req.body;
  const order = await FoodOrder.findById(req.params.id);

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: updateOrderStatus | User: ${req.user?.user_id || 'unknown'} | Details: Updating food order ${req.params.id} to status ${status}`,
  );

  if (!order) return error(res, 404, 'Order not found.');

  // Cancelling here would skip the refund entirely — the model permits
  // PLACED/CONFIRMED -> CANCELLED, so a paid order could be voided with the customer's
  // money kept. Route it to the endpoint that actually refunds.
  if (status === 'CANCELLED') {
    return error(
      res,
      400,
      'Use PUT /api/food-orders/:id/cancel to cancel an order; this endpoint does not process refunds.',
    );
  }

  // Store previous status for transition validation
  order._previousStatus = order.status;
  order.status = status;

  if (status === 'DELIVERED') {
    order.completedAt = new Date();
    order.paymentStatus = 'PAID';
  }

  if (estimatedReadyTime) {
    order.estimatedReadyTime = new Date(estimatedReadyTime);
  }

  await order.save();

  if (status === 'DELIVERED') {
    const { awardFoodOrderCompletionCredits } = require('../services/creditRewardService');
    await awardFoodOrderCompletionCredits(order);
  }

  const populated = await FoodOrder.findById(order._id)
    .populate('customer', 'name email')
    .populate('entity', 'name');

  // Send notification to customer
  try {
    const entityDoc = await Entity.findById(order.entity).select('name');
    await notifyFoodOrderStatusUpdate(order.customer, {
      orderId: order._id,
      orderNumber: order.orderNumber,
      entityName: entityDoc?.name || 'Workspace',
      newStatus: status,
      estimatedReadyTime: order.estimatedReadyTime,
    });
  } catch (notifErr) {
    console.error('Food order status notification error:', notifErr);
  }

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: updateOrderStatus | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Food order ${req.params.id} status updated to ${status}`,
  );
  success(res, 200, `Order status updated to ${status}`, { order: populated });
});

// ─── CANCEL OR REJECT ORDER ─────────────────────────────────────────────────────────────

exports.cancelOrder = asyncErrorHandler(async (req, res) => {
  const { reason, refundMode } = req.body;
  const order = await FoodOrder.findById(req.params.id);

  if (!order) return error(res, 404, 'Order not found.');

  if (['READY', 'DELIVERED', 'CANCELLED', 'REJECTED'].includes(order.status)) {
    return error(res, 400, `Cannot modify an order that is ${order.status.toLowerCase()}.`);
  }

  const cancelledBy =
    order.customer.toString() === req.user.user_id.toString() ? 'customer' : 'entity';

  order._previousStatus = order.status;
  
  if (cancelledBy === 'customer') {
    order.status = 'CANCELLED';
    order.cancelledAt = new Date();
    order.cancellationReason = reason || '';
    order.refundMode = 'credits'; // Enforce credits for user cancellation

    const refundResult = await refundFoodOrder(order, { 
      reason, 
      cancelledBy, 
      refundMode: 'credits',
      refundPercentage: 50 // 50% penalty
    });

    try {
      if (refundResult.refundStatus === 'processed') {
        await reverseCommissionAndDebitEntity({
          sourceType: 'FoodOrder',
          sourceId: order._id,
          reversalPercentage: 100, // Still reverse 100% of entity payout since order is cancelled
          reason: 'food_order_cancelled',
          refundId: order.refundId || null,
        });
      }
    } catch (reversalError) {
      logger.error(`[COMMISSION-REVERSAL] FoodOrder ${order._id} payout reversal failed: ${reversalError.message}`);
    }

    try {
      const entityDoc = await Entity.findById(order.entity).populate('owner', '_id name');
      const ownerId = entityDoc?.owner?._id || entityDoc?.owner;
      const customer = await User.findById(order.customer, 'name');

      await notifyFoodOrderCancelled(order.customer, ownerId, {
        orderId: order._id,
        orderNumber: order.orderNumber,
        entityName: entityDoc?.name || 'Workspace',
        customerName: customer?.name || 'Customer',
        cancelledBy,
        reason: reason || '',
        refund: {
          amount: refundResult.totalRefunded,
          status: refundResult.refundStatus,
          timeline: 'credits',
        },
      });
    } catch (notifErr) {
      console.error('Food order cancellation notification error:', notifErr);
    }

    return success(res, 200, 'Order cancelled successfully', { order, refund: refundResult });

  } else {
    // ── Entity Rejection ────────────────────────────────────────────────────
    order.status = 'REJECTED';
    order.cancelledAt = new Date();
    order.cancellationReason = reason || '';

    // Determine what money was actually collected.
    // paymentStatus='PENDING' means the Razorpay checkout was never completed — no money
    // was captured, so there is nothing to refund.
    const moneyWasCaptured = order.paymentStatus === 'PAID';
    const hasGatewayPortion =
      moneyWasCaptured &&
      order.finalAmount > 0 &&
      ['razorpay', 'wallet', 'partial'].includes(order.paymentMethod);
    const hasCreditOnlyPayment =
      moneyWasCaptured &&
      order.creditsUsed > 0 &&
      !hasGatewayPortion; // credits-only or partial that was not captured via gateway

    if (hasGatewayPortion) {
      // User paid via gateway — let them choose: original method or wallet credits.
      // Also automatically restore any credit portion used in a partial payment.
      order.refundStatus = 'pending_user_choice';
      await order.save();

      // Restore the credits portion of a partial payment immediately (gateway portion
      // will be refunded after user makes their choice via /claim-refund).
      if (order.creditsUsed > 0) {
        try {
          await restoreRedeemedCredits(order.customer, order._id, {
            reason: `Food order ${order.orderNumber} rejected — credits returned`,
            onModel: 'FoodOrder',
          });
          logger.info(`[REFUND] Credits portion restored immediately for partial order ${order.orderNumber}`);
        } catch (creditErr) {
          logger.error(`[REFUND] Credit restore failed for partial order ${order.orderNumber}: %O`, creditErr);
        }
      }

    } else if (hasCreditOnlyPayment) {
      // Credits-only payment — refund immediately, no choice needed.
      // refundFoodOrder internally saves the order so we skip the outer save.
      const refundResult = await refundFoodOrder(order, {
        reason,
        cancelledBy,
        refundMode: 'credits',
        refundPercentage: 100,
      });
      try {
        if (refundResult.refundStatus === 'processed') {
          await reverseCommissionAndDebitEntity({
            sourceType: 'FoodOrder',
            sourceId: order._id,
            reversalPercentage: 100,
            reason: 'food_order_rejected',
            refundId: null,
          });
        }
      } catch (err) {
        logger.error(`[COMMISSION-REVERSAL] FoodOrder ${order._id} payout reversal failed: ${err.message}`);
      }

    } else {
      // No money collected (PENDING payment / complementary order).
      order.refundStatus = 'none';
      await order.save();
    }

    // Re-fetch to get the latest saved state (refundFoodOrder may have mutated it).
    const savedOrder = await FoodOrder.findById(order._id);

    try {
      const entityDoc = await Entity.findById(order.entity).populate('owner', '_id name');
      const ownerId = entityDoc?.owner?._id || entityDoc?.owner;
      const customer = await User.findById(order.customer, 'name');

      await notifyFoodOrderCancelled(order.customer, ownerId, {
        orderId: savedOrder._id,
        orderNumber: savedOrder.orderNumber,
        entityName: entityDoc?.name || 'Workspace',
        customerName: customer?.name || 'Customer',
        cancelledBy,
        reason: reason || '',
        refund: {
          amount: savedOrder.finalAmount,
          status: savedOrder.refundStatus,
          timeline: savedOrder.refundStatus === 'pending_user_choice' ? 'pending_user_choice' : savedOrder.refundStatus,
        },
      });
    } catch (notifErr) {
      console.error('Food order rejection notification error:', notifErr);
    }

    return success(res, 200, 'Order rejected successfully. User notified to claim refund.', { order: savedOrder });
  }
});

// ─── CLAIM REFUND ─────────────────────────────────────────────────────────────

exports.claimRefund = asyncErrorHandler(async (req, res) => {
  const { refundMode } = req.body;
  const order = await FoodOrder.findById(req.params.id);

  if (!order) return error(res, 404, 'Order not found.');

  if (order.customer.toString() !== req.user.user_id.toString()) {
    return error(res, 403, 'Unauthorized.');
  }

  if (order.status !== 'REJECTED' || order.refundStatus !== 'pending_user_choice') {
    return error(res, 400, `Refund cannot be claimed for this order (status: ${order.status}, refundStatus: ${order.refundStatus}).`);
  }

  if (!['credits', 'original'].includes(refundMode)) {
    return error(res, 400, 'Invalid refund mode. Must be "credits" or "original".');
  }

  logger.info(`[CLAIM-REFUND] Processing refund for order ${order.orderNumber} | mode: ${refundMode} | amount: ₹${order.finalAmount}`);

  order.refundMode = refundMode;

  const refundResult = await refundFoodOrder(order, {
    reason: order.cancellationReason || 'Order rejected by entity',
    cancelledBy: 'entity',
    refundMode,
    refundPercentage: 100,
  });

  logger.info(`[CLAIM-REFUND] Refund result for order ${order.orderNumber}: %O`, refundResult);

  // Re-fetch the saved state (refundFoodOrder mutates and saves the order)
  const savedOrder = await FoodOrder.findById(order._id);

  // If the refund actually failed at the gateway level, surface it as an error
  if (refundResult.refundStatus === 'failed') {
    logger.error(`[CLAIM-REFUND] Refund FAILED for order ${order.orderNumber}. Manual intervention required.`);
    return error(
      res,
      500,
      'Refund could not be processed at the payment gateway. Please try again or contact support.',
    );
  }

  try {
    if (refundResult.refundStatus === 'processed') {
      await reverseCommissionAndDebitEntity({
        sourceType: 'FoodOrder',
        sourceId: savedOrder._id,
        reversalPercentage: 100,
        reason: 'food_order_rejected',
        refundId: savedOrder.refundId || null,
      });
    }
  } catch (reversalError) {
    logger.error(`[COMMISSION-REVERSAL] FoodOrder ${savedOrder._id} payout reversal failed: ${reversalError.message}`);
  }

  const message =
    refundMode === 'credits'
      ? `Refund of ₹${refundResult.totalRefunded} has been added to your WorkLeisure Credits instantly.`
      : `Refund of ₹${refundResult.totalRefunded} initiated to your original payment method (5-7 business days).`;

  return success(res, 200, message, { order: savedOrder, refund: refundResult });
});

