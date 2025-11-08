const express = require('express');
const router = express.Router();
const { createPurchaseTransaction, createCashoutRequest, completeCashout, rejectCashout } = require('../controllers/walletTransactionController');
const { auth, authorize } = require('../middlewares/auth');

/**
 * @swagger
 * tags:
 *   name: Wallet Transactions
 *   description: API for managing wallet transactions, purchases, and cashouts
 */

/**
 * @swagger
 * /wallet-transactions/purchase:
 *   post:
 *     summary: Create a new purchase transaction
 *     tags: [Wallet Transactions]
 *     description: Records a new purchase transaction in the user's wallet.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - amount
 *               - description
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user making the purchase.
 *                 example: 60d0fe4f5311236168a109c0
 *               amount:
 *                 type: number
 *                 description: The amount of the purchase.
 *                 example: 100.00
 *               description:
 *                 type: string
 *                 description: Description of the purchase.
 *                 example: "Coffee purchase at Cafe X"
 *               entityId:
 *                 type: string
 *                 description: Optional. ID of the entity where the purchase was made.
 *                 example: 60d0fe4f5311236168a109c1
 *     responses:
 *       201:
 *         description: Purchase transaction created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Purchase transaction created" }
 *                 transaction:
 *                   $ref: '#/components/schemas/WalletTransaction'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Purchase transaction created"
 *                   transaction:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     amount: 100.00
 *                     type: "debit"
 *                     description: "Coffee purchase at Cafe X"
 *                     entityId: "60d0fe4f5311236168a109c2"
 *                     status: "completed"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or insufficient balance.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid amount for purchase
 *               InsufficientBalance:
 *                 value:
 *                   success: false
 *                   message: Insufficient balance in wallet
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/wallet-transactions/purchase', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               amount: 100.00,
 *               description: "Coffee purchase at Cafe X",
 *               entityId: "60d0fe4f5311236168a109c1"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/wallet-transactions/purchase" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "amount": 100.00, "description": "Coffee purchase at Cafe X", "entityId": "60d0fe4f5311236168a109c1"}'
 * */
router.post('/purchase', auth, createPurchaseTransaction);
/**
 * @swagger
 * /wallet-transactions/cashout-request:
 *   post:
 *     summary: Request a cashout from wallet
 *     tags: [Wallet Transactions]
 *     description: Allows a user to request a cashout of funds from their wallet.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - amount
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user requesting cashout.
 *                 example: 60d0fe4f5311236168a109c0
 *               amount:
 *                 type: number
 *                 description: The amount to cashout.
 *                 example: 50.00
 *               bankDetailsId:
 *                 type: string
 *                 description: Optional. ID of the bank details to transfer funds to.
 *                 example: 60d0fe4f5311236168a109c1
 *     responses:
 *       201:
 *         description: Cashout request created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Cashout request created" }
 *                 cashoutRequest:
 *                   $ref: '#/components/schemas/CashoutRequest'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Cashout request created"
 *                   cashoutRequest:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     amount: 50.00
 *                     status: "pending"
 *                     bankDetailsId: "60d0fe4f5311236168a109c2"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or insufficient balance.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid amount for cashout
 *               InsufficientBalance:
 *                 value:
 *                   success: false
 *                   message: Insufficient balance for cashout
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/wallet-transactions/cashout-request', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               amount: 50.00,
 *               bankDetailsId: "60d0fe4f5311236168a109c1"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/wallet-transactions/cashout-request" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "amount": 50.00, "bankDetailsId": "60d0fe4f5311236168a109c1"}'
 * */
router.post('/cashout-request', auth, createCashoutRequest);
/**
 * @swagger
 * /wallet-transactions/cashout-complete:
 *   post:
 *     summary: Complete a cashout request (Admin only)
 *     tags: [Wallet Transactions]
 *     description: Marks a cashout request as completed by an administrator.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - cashoutRequestId
 *             properties:
 *               cashoutRequestId:
 *                 type: string
 *                 description: ID of the cashout request to complete.
 *                 example: 60d0fe4f5311236168a109c0
 *               transactionId:
 *                 type: string
 *                 description: Optional. External transaction ID for the payout.
 *                 example: "txn_1234567890"
 *     responses:
 *       200:
 *         description: Cashout request completed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Cashout request completed" }
 *                 cashoutRequest:
 *                   $ref: '#/components/schemas/CashoutRequest'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Cashout request completed"
 *                   cashoutRequest:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     amount: 50.00
 *                     status: "completed"
 *                     bankDetailsId: "60d0fe4f5311236168a109c2"
 *                     transactionId: "txn_1234567890"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid request ID or already completed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidRequest:
 *                 value:
 *                   success: false
 *                   message: Invalid cashout request ID
 *               AlreadyCompleted:
 *                 value:
 *                   success: false
 *                   message: Cashout request already completed
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can perform this action
 *       404:
 *         description: Cashout request not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Cashout request not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/wallet-transactions/cashout-complete', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               cashoutRequestId: "60d0fe4f5311236168a109c0",
 *               transactionId: "txn_1234567890"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/wallet-transactions/cashout-complete" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"cashoutRequestId": "60d0fe4f5311236168a109c0", "transactionId": "txn_1234567890"}'
 * */
router.post('/cashout-complete', auth, authorize(['admin']), completeCashout);
/**
 * @swagger
 * /wallet-transactions/cashout-reject:
 *   post:
 *     summary: Reject a cashout request (Admin only)
 *     tags: [Wallet Transactions]
 *     description: Rejects a cashout request by an administrator.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - cashoutRequestId
 *               - reason
 *             properties:
 *               cashoutRequestId:
 *                 type: string
 *                 description: ID of the cashout request to reject.
 *                 example: 60d0fe4f5311236168a109c0
 *               reason:
 *                 type: string
 *                 description: Reason for rejecting the cashout request.
 *                 example: "Insufficient funds or invalid bank details."
 *     responses:
 *       200:
 *         description: Cashout request rejected successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Cashout request rejected" }
 *                 cashoutRequest:
 *                   $ref: '#/components/schemas/CashoutRequest'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Cashout request rejected"
 *                   cashoutRequest:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     amount: 50.00
 *                     status: "rejected"
 *                     bankDetailsId: "60d0fe4f5311236168a109c2"
 *                     reason: "Insufficient funds"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid request ID or already processed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidRequest:
 *                 value:
 *                   success: false
 *                   message: Invalid cashout request ID
 *               AlreadyProcessed:
 *                 value:
 *                   success: false
 *                   message: Cashout request already processed
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can perform this action
 *       404:
 *         description: Cashout request not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Cashout request not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/wallet-transactions/cashout-reject', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               cashoutRequestId: "60d0fe4f5311236168a109c0",
 *               reason: "Insufficient funds"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/wallet-transactions/cashout-reject" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"cashoutRequestId": "60d0fe4f5311236168a109c0", "reason": "Insufficient funds"}'
 * */
router.post('/cashout-reject', auth, authorize(['admin']), rejectCashout);

module.exports = router;
