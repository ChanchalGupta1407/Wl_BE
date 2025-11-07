const express = require('express');
const router = express.Router();
const {
  addCreditPoint,
  getUserCreditPoints,
  redeemPoints,
} = require('../controllers/creditpoint');
const { isAdmin } = require('../middlewares/adminAuth');

/**
 * @swagger
 * tags:
 *   name: Credit Points
 *   description: API for managing user credit points and redemptions
 */

/**
 * @swagger
 * /creditpoint/add-credit:
 *   post:
 *     summary: Add credit points to a user (Admin only)
 *     tags: [Credit Points]
 *     description: Allows an admin to manually add credit points to a specific user's account.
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
 *               - amount
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user to add credit points to.
 *                 example: 60d0fe4f5311236168a109c0
 *               points:
 *                 type: number
 *                 description: Number of credit points to add.
 *                 example: 500
 *               amount:
 *                 type: number
 *                 description: Monetary value associated with the added points.
 *                 example: 5000
 *               bookingId:
 *                 type: string
 *                 description: Optional. Booking ID if points are related to a specific booking.
 *                 example: 60d0fe4f5311236168a109c1
 *     responses:
 *       201:
 *         description: Credit points added successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Credit points added successfully" }
 *                 creditPoint:
 *                   $ref: '#/components/schemas/CreditPoint'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Credit points added successfully"
 *                   creditPoint:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     points: 500
 *                     amount: 5000
 *                     bookingId: "60d0fe4f5311236168a109c2"
 *                     type: "added"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: "Missing required fields: userId, points, amount"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Points must be a positive number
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
 *           fetch('/api/creditpoint/add-credit', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               points: 500,
 *               amount: 5000
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/creditpoint/add-credit" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "points": 500, "amount": 5000}'
 * */
router.post('/add-credit', isAdmin, addCreditPoint);

/**
 * @swagger
 * /creditpoint/creditpoints/{userId}:
 *   get:
 *     summary: Get user's credit points
 *     tags: [Credit Points]
 *     description: Retrieves the total credit points and their details for a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to retrieve credit points for.
 *     responses:
 *       200:
 *         description: User's credit points retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 totalPoints: { type: number, example: 1500 }
 *                 creditPoints:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/CreditPoint'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   totalPoints: 1500
 *                   creditPoints:
 *                     - _id: "60d0fe4f5311236168a109c0"
 *                       userId: "60d0fe4f5311236168a109c1"
 *                       points: 1000
 *                       amount: 10000
 *                       type: "added"
 *                       createdAt: "2025-10-01T10:00:00.000Z"
 *                       updatedAt: "2025-10-01T10:00:00.000Z"
 *                     - _id: "60d0fe4f5311236168a109c2"
 *                       userId: "60d0fe4f5311236168a109c1"
 *                       points: 500
 *                       amount: 5000
 *                       type: "redeemed"
 *                       createdAt: "2025-10-15T10:00:00.000Z"
 *                       updatedAt: "2025-10-15T10:00:00.000Z"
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
 *         description: Forbidden (user can only view their own credit points unless admin)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Access denied to other user's credit points
 *       404:
 *         description: User not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/creditpoint/creditpoints/60d0fe4f5311236168a109c1', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/creditpoint/creditpoints/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/creditpoints/:userId', getUserCreditPoints);

/**
 * @swagger
 * /creditpoint/redeem:
 *   post:
 *     summary: Redeem credit points
 *     tags: [Credit Points]
 *     description: Allows a user to redeem their accumulated credit points for a booking or other purposes.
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
 *               - pointsToRedeem
 *               - bookingId
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user redeeming points.
 *                 example: 60d0fe4f5311236168a109c0
 *               pointsToRedeem:
 *                 type: number
 *                 description: Number of credit points to redeem.
 *                 example: 100
 *               bookingId:
 *                 type: string
 *                 description: ID of the booking for which points are being redeemed.
 *                 example: 60d0fe4f5311236168a109c1
 *     responses:
 *       200:
 *         description: Credit points redeemed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Credit points redeemed successfully" }
 *                 redeemedAmount: { type: number, example: 1000 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Credit points redeemed successfully"
 *                   redeemedAmount: 1000
 *       400:
 *         description: Bad Request - Insufficient points or invalid redemption.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InsufficientPoints:
 *                 value:
 *                   success: false
 *                   message: Insufficient credit points for redemption
 *               InvalidRedemption:
 *                 value:
 *                   success: false
 *                   message: Invalid redemption request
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
 *       404:
 *         description: User or Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               UserNotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
 *               BookingNotFound:
 *                 value:
 *                   success: false
 *                   message: Booking not found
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
 *           fetch('/api/creditpoint/redeem', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               pointsToRedeem: 100,
 *               bookingId: "60d0fe4f5311236168a109c1"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/creditpoint/redeem" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "pointsToRedeem": 100, "bookingId": "60d0fe4f5311236168a109c1"}'
 * */
router.post('/redeem', redeemPoints);

module.exports = router;
