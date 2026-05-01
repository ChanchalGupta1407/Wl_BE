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
        (c) => (c.name === group.name || c.groupName === group.name)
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

  // Handle credits
  let creditsUsed = 0;
  let finalAmount = totalAmount;

  if (creditsToUse > 0 && (paymentMethod === 'credits' || paymentMethod === 'partial')) {
    const user = await User.findById(userId);
    const availableCredits = user?.creditPoints?.balance || 0;
    creditsUsed = Math.min(creditsToUse, availableCredits, totalAmount);
    finalAmount = totalAmount - creditsUsed;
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
    await User.findByIdAndUpdate(userId, {
      $inc: { 'creditPoints.balance': -creditsUsed },
    });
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
    await User.findByIdAndUpdate(userId, {
      $inc: { 'creditPoints.balance': -order.creditsUsed },
    });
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

// ─── CANCEL ORDER ─────────────────────────────────────────────────────────────

exports.cancelOrder = asyncErrorHandler(async (req, res) => {
  const { reason } = req.body;
  const order = await FoodOrder.findById(req.params.id);

  if (!order) return error(res, 404, 'Order not found.');

  if (['READY', 'DELIVERED', 'CANCELLED'].includes(order.status)) {
    return error(res, 400, `Cannot cancel an order that is ${order.status.toLowerCase()}.`);
  }

  order._previousStatus = order.status;
  order.status = 'CANCELLED';
  order.cancelledAt = new Date();
  order.cancellationReason = reason || '';

  // Refund credits if used
  if (order.creditsUsed > 0) {
    await User.findByIdAndUpdate(order.customer, {
      $inc: { 'creditPoints.balance': order.creditsUsed },
    });
    order.refundAmount = (order.refundAmount || 0) + order.creditsUsed;
    order.refundStatus = 'processed';
  }

  // Refund Razorpay payment if applicable
  if (order.paymentStatus === 'PAID' && order.finalAmount > 0 && order.paymentId) {
    try {
      logger.info(`[REFUND] Attempting Razorpay refund for order ${order.orderNumber}`);
      const refund = await razorpayService.createRefund(order.paymentId, order.finalAmount, {
        reason: reason || 'Order rejected by restaurant',
        orderNumber: order.orderNumber,
      });
      
      if (refund) {
        order.refundAmount = (order.refundAmount || 0) + order.finalAmount;
        order.refundStatus = 'processed';
        order.paymentStatus = 'REFUNDED';
        logger.info(`[REFUND] Razorpay refund processed: ${refund.id}`);
      }
    } catch (refundErr) {
      logger.error(`[REFUND] Razorpay refund failed for order ${order.orderNumber}: %O`, refundErr);
      order.refundStatus = 'failed';
      // We don't block the cancellation even if refund fails, but we mark it for manual intervention
    }
  }

  await order.save();

  // Send cancellation notifications
  try {
    const entityDoc = await Entity.findById(order.entity).populate('owner', '_id name');
    const ownerId = entityDoc?.owner?._id || entityDoc?.owner;
    const customer = await User.findById(order.customer, 'name');
    if (ownerId) {
      await notifyFoodOrderCancelled(order.customer, ownerId, {
        orderId: order._id,
        orderNumber: order.orderNumber,
        entityName: entityDoc?.name || 'Workspace',
        customerName: customer?.name || 'Customer',
        reason: reason || '',
      });
    }
  } catch (notifErr) {
    console.error('Food order cancellation notification error:', notifErr);
  }

  success(res, 200, 'Order cancelled successfully', { order });
});
