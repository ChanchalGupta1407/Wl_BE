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
  claimRefund,
} = require('../controllers/foodOrderController');

// ─── Customer Endpoints ───────────────────────────────────────────────────────

/**
 * @swagger
 * tags:
 *   name: Food Orders
 *   description: Food order management endpoints
 */

/**
 * @swagger
 * /api/food-orders:
 *   post:
 *     summary: Place a new food order
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - entityId
 *               - items
 *               - bookingId
 *             properties:
 *               entityId:
 *                 type: string
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *               bookingId:
 *                 type: string
 *               paymentMethod:
 *                 type: string
 *     responses:
 *       201:
 *         description: Order placed successfully
 *       400:
 *         description: Invalid input
 */
// Place a new food order
router.post('/food-orders', validateRequiredFields(['entityId', 'items', 'bookingId']), placeOrder);

/**
 * @swagger
 * /api/food-orders/verify-payment:
 *   post:
 *     summary: Verify Razorpay payment for a food order
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - foodOrderId
 *               - orderId
 *               - paymentId
 *               - signature
 *             properties:
 *               foodOrderId:
 *                 type: string
 *               orderId:
 *                 type: string
 *               paymentId:
 *                 type: string
 *               signature:
 *                 type: string
 *     responses:
 *       200:
 *         description: Payment verified successfully
 *       400:
 *         description: Invalid signature or input
 */
// Verify payment
router.post(
  '/food-orders/verify-payment',
  validateRequiredFields(['foodOrderId', 'orderId', 'paymentId', 'signature']),
  verifyFoodOrderPayment,
);

/**
 * @swagger
 * /api/food-orders/my-orders:
 *   get:
 *     summary: Get current user's food orders
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of user's food orders
 */
// Get current user's orders
router.get('/food-orders/my-orders', getMyOrders);

/**
 * @swagger
 * /api/food-orders/{id}:
 *   get:
 *     summary: Get a specific food order by ID
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Food order details
 *       404:
 *         description: Order not found
 */
// Get order by ID
router.get('/food-orders/:id', getOrderById);

/**
 * @swagger
 * /api/food-orders/{id}/cancel:
 *   put:
 *     summary: Cancel a food order
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Order cancelled successfully
 */
// Cancel an order
router.put('/food-orders/:id/cancel', cancelOrder);
router.post('/food-orders/:id/claim-refund', claimRefund);

// ─── Entity Manager Endpoints ─────────────────────────────────────────────────

/**
 * @swagger
 * /api/food-orders/entity/{entityId}:
 *   get:
 *     summary: Get all food orders for a specific entity
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of entity's food orders
 */
// Get all orders for an entity
router.get('/food-orders/entity/:entityId', getEntityOrders);

/**
 * @swagger
 * /api/food-orders/{id}/status:
 *   put:
 *     summary: Update food order status
 *     tags: [Food Orders]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [pending, accepted, preparing, ready, delivered, cancelled]
 *     responses:
 *       200:
 *         description: Order status updated successfully
 */
// Update order status
router.put('/food-orders/:id/status', validateRequiredFields(['status']), updateOrderStatus);

module.exports = router;
