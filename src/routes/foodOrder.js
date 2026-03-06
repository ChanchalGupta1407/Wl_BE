const express = require('express');
const router = express.Router();
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  placeOrder,
  getOrderById,
  getEntityOrders,
  getMyOrders,
  updateOrderStatus,
  cancelOrder,
  verifyFoodOrderPayment,
} = require('../controllers/foodOrderController');

// ─── Customer Endpoints ───────────────────────────────────────────────────────

// Place a new food order
router.post(
  '/food-orders',
  validateRequiredFields(['entityId', 'items', 'bookingId']),
  placeOrder,
);

// Verify payment
router.post(
  '/food-orders/verify-payment',
  validateRequiredFields(['foodOrderId', 'orderId', 'paymentId', 'signature']),
  verifyFoodOrderPayment,
);

// Get current user's orders
router.get('/food-orders/my-orders', getMyOrders);

// Get order by ID
router.get('/food-orders/:id', getOrderById);

// Cancel an order
router.put('/food-orders/:id/cancel', cancelOrder);

// ─── Entity Manager Endpoints ─────────────────────────────────────────────────

// Get all orders for an entity
router.get('/food-orders/entity/:entityId', getEntityOrders);

// Update order status
router.put(
  '/food-orders/:id/status',
  validateRequiredFields(['status']),
  updateOrderStatus,
);

module.exports = router;
