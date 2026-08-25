const express = require('express');
const router = express.Router();
const {
  createCreditPointEntry, // Renamed from addCreditPoint
  getUserCreditBalance, // Renamed from getUserCreditPoints
  getUserCreditHistory, // Added
} = require('../controllers/creditpoint');
const {
  getPublicCreditConfig,
  previewCreditRedemption,
} = require('../controllers/creditConfigController');
const { isAdmin } = require('../middlewares/adminAuth');
const { authorize } = require('../middlewares/auth');

// Public credit rules — no auth required
router.get('/config', getPublicCreditConfig);
router.post('/preview-redeem', previewCreditRedemption);

/**
 * @swagger
 * tags:
 *   name: Credit Points
 *   description: API for managing user credit points and redemptions
 */

/**
 * @swagger
 * /creditpoint:
 *   post:
 *     summary: Create a new credit point entry for a user (Admin only)
 *     tags: [Credit Points]
 *     description: Allows an admin to create a new credit point entry (add or deduct) for a specific user's account.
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
 *               - points
 *               - source
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user.
 *                 example: 60d0fe4f5311236168a109c0
 *               points:
 *                 type: number
 *                 description: Number of credit points (positive for adding, negative for deducting).
 *                 example: 500
 *               source:
 *                 type: string
 *                 description: Source of the credit point entry (e.g., "ADMIN_ADD", "BOOKING_PAYMENT", "PURCHASE", "DEDUCTION").
 *                 example: ADMIN_ADD
 *               sourceId:
 *                 type: string
 *                 description: Optional. ID of the source document (e.g., bookingId, purchaseId).
 *                 example: 60d0fe4f5311236168a109c1
 *               onModel:
 *                 type: string
 *                 description: Optional. The model name of the source document (e.g., "Booking", "Purchase").
 *                 example: Booking
 *               remarks:
 *                 type: string
 *                 description: Optional. Any additional remarks for the entry.
 *                 example: Manual adjustment by admin
 *               expiryDate:
 *                 type: string
 *                 format: date-time
 *                 description: Optional. Date when these credit points expire.
 *                 example: 2026-12-01T10:00:00.000Z
 *     responses:
 *       201:
 *         description: Credit point entry created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Credit point entry created successfully" }
 *                 data:
 *                   $ref: '#/components/schemas/CreditPoint'
 *       400:
 *         description: Bad Request - Invalid input or missing required fields.
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (only admin can access)
 *       500:
 *         description: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/creditpoint', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               points: 500,
 *               source: "ADMIN_ADD",
 *               remarks: "Manual credit add"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/creditpoint" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "points": 500, "source": "ADMIN_ADD", "remarks": "Manual credit add"}'
 * */
router.post('/', isAdmin, createCreditPointEntry); // Updated route and controller function

/**
 * @swagger
 * /creditpoint/user/{userId}/balance:
 *   get:
 *     summary: Get user's total active credit balance
 *     tags: [Credit Points]
 *     description: Retrieves the aggregated available credit points for a specific user, considering active and non-expired entries.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to retrieve credit balance for.
 *     responses:
 *       200:
 *         description: User's credit balance retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 creditBalance: { type: number, example: 1500 }
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (user can only view their own credit points unless admin)
 *       404:
 *         description: User not found.
 *       500:
 *         description: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/creditpoint/user/60d0fe4f5311236168a109c1/balance', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/creditpoint/user/60d0fe4f5311236168a109c1/balance" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get(
  '/user/:userId/balance',
  authorize(['admin', 'professional', 'individual', 'entity_manager']),
  getUserCreditBalance,
); // Updated route and controller function

/**
 * @swagger
 * /creditpoint/user/{userId}/history:
 *   get:
 *     summary: Get user's credit point transaction history
 *     tags: [Credit Points]
 *     description: Retrieves the detailed transaction history of credit points for a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to retrieve credit history for.
 *     responses:
 *       200:
 *         description: User's credit history retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/CreditPoint'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: User not found.
 *       500:
 *         description: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/creditpoint/user/60d0fe4f5311236168a109c1/history', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/creditpoint/user/60d0fe4f5311236168a109c1/history" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get(
  '/user/:userId/history',
  authorize(['admin', 'professional', 'individual', 'entity_manager']),
  getUserCreditHistory,
); // New route

module.exports = router;
