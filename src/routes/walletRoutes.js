const express = require('express');
const router = express.Router();
const {
  createPurchaseTransaction,
  createCashoutRequest,
  completeCashout,
  manualSettleCashout,
  rejectCashout,
  getWalletDetails,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  getWalletTransactions,
  getEntityWalletTransactions,
  addMoneyToWallet,
  getAllCashoutRequests,
  createSendMoneyOrder,
  verifySendMoneyPayment,
} = require('../controllers/walletController');
const { authorize } = require('../middlewares/auth');

/**
 * @swagger
 * tags:
 *   name: Wallet
 *   description: Wallet, points, and transaction management
 */

/**
 * @swagger
 * /api/wallet/details:
 *   get:
 *     summary: Get wallet details
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Wallet details fetched successfully
 */
router.get('/details', getWalletDetails);

/**
 * @swagger
 * /api/wallet/purchase:
 *   post:
 *     summary: Create a purchase transaction
 *     tags: [Wallet]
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
 *               - amount
 *             properties:
 *               entityId:
 *                 type: string
 *               amount:
 *                 type: number
 *     responses:
 *       201:
 *         description: Purchase transaction completed
 */
router.post('/purchase', createPurchaseTransaction);

/**
 * @swagger
 * /api/wallet/send-to-entity:
 *   post:
 *     summary: Legacy endpoint for purchase transaction
 *     tags: [Wallet]
 *     deprecated: true
 *     security:
 *       - bearerAuth: []
 */
router.post('/send-to-entity', createPurchaseTransaction); // legacy

/**
 * @swagger
 * /api/wallet/send-money/create-order:
 *   post:
 *     summary: Create an order to send money/credits
 *     tags: [Wallet]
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
 *               - amount
 *             properties:
 *               entityId:
 *                 type: string
 *               amount:
 *                 type: number
 *               pointsToRedeem:
 *                 type: number
 *     responses:
 *       200:
 *         description: Order created
 */
router.post('/send-money/create-order', createSendMoneyOrder);

/**
 * @swagger
 * /api/wallet/send-money/verify:
 *   post:
 *     summary: Verify payment for send money order
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - transactionId
 *             properties:
 *               orderId:
 *                 type: string
 *               paymentId:
 *                 type: string
 *               signature:
 *                 type: string
 *               transactionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Payment verified
 */
router.post('/send-money/verify', verifySendMoneyPayment);

/**
 * @swagger
 * /api/wallet/cashout-request:
 *   post:
 *     summary: Create a cashout request
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - amount
 *             properties:
 *               amount:
 *                 type: number
 *     responses:
 *       201:
 *         description: Cashout request created
 */
router.post('/cashout-request', authorize(['entity_manager', 'professional']), createCashoutRequest);

/**
 * @swagger
 * /api/wallet/cashout-complete:
 *   post:
 *     summary: Complete a cashout (Admin only)
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - transactionId
 *             properties:
 *               transactionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Cashout completed
 */
router.post('/cashout-complete', authorize(['admin']), completeCashout);

/**
 * @swagger
 * /api/wallet/cashout-manual-settle:
 *   post:
 *     summary: Manually settle a cashout (Admin only)
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - transactionId
 *             properties:
 *               transactionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Cashout manually settled
 */
router.post('/cashout-manual-settle', authorize(['admin']), manualSettleCashout);

/**
 * @swagger
 * /api/wallet/cashout-reject:
 *   post:
 *     summary: Reject a cashout request (Admin only)
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - transactionId
 *             properties:
 *               transactionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Cashout rejected
 */
router.post('/cashout-reject', authorize(['admin']), rejectCashout);

/**
 * @swagger
 * /api/wallet/admin/cashout-requests:
 *   get:
 *     summary: Get all cashout requests (Admin only)
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of cashout requests
 */
router.get('/admin/cashout-requests', authorize(['admin']), getAllCashoutRequests);

/**
 * @swagger
 * /api/wallet/payment-methods:
 *   get:
 *     summary: Get saved payment methods
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of payment methods
 */
router.get('/payment-methods', getPaymentMethods);

/**
 * @swagger
 * /api/wallet/payment-methods:
 *   post:
 *     summary: Add a new payment method
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Payment method added
 */
router.post('/payment-methods', addPaymentMethod);

/**
 * @swagger
 * /api/wallet/payment-methods/{id}:
 *   delete:
 *     summary: Delete a payment method
 *     tags: [Wallet]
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
 *         description: Payment method deleted
 */
router.delete('/payment-methods/:id', deletePaymentMethod);

/**
 * @swagger
 * /api/wallet/transactions:
 *   get:
 *     summary: Get user's wallet transactions
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of transactions
 */
router.get('/transactions', getWalletTransactions);

/**
 * @swagger
 * /api/wallet/entity/transactions:
 *   get:
 *     summary: Get entity's wallet transactions
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of entity transactions
 */
router.get('/entity/transactions', authorize(['entity_manager', 'professional']), getEntityWalletTransactions);

/**
 * @swagger
 * /api/wallet/add-money:
 *   post:
 *     summary: Add money/credits to wallet
 *     tags: [Wallet]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - amount
 *             properties:
 *               amount:
 *                 type: number
 *     responses:
 *       200:
 *         description: Money added successfully
 */
router.post('/add-money', addMoneyToWallet);

module.exports = router;
