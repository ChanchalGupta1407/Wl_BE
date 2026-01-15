const express = require('express');
const router = express.Router();
const {
  createSupportTicket,
  getUserSupportTickets,
  getSupportTicketById,
} = require('../controllers/supportTicketController');

/**
 * @swagger
 * tags:
 *   name: Support Tickets
 *   description: Support ticket management for users
 */

/**
 * @swagger
 * /support-tickets:
 *   post:
 *     summary: Create a new support ticket
 *     tags: [Support Tickets]
 *     description: Allows authenticated users to create a support ticket with optional images
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - category
 *               - subject
 *               - description
 *             properties:
 *               category:
 *                 type: string
 *                 enum: [BOOKING_ISSUE, PAYMENT_DISPUTE, TECHNICAL_ISSUE, OTHER]
 *                 example: BOOKING_ISSUE
 *               subject:
 *                 type: string
 *                 example: Unable to check in at venue
 *               description:
 *                 type: string
 *                 example: I arrived at the venue but the staff said my booking was not in their system.
 *               bookingId:
 *                 type: string
 *                 example: 60d0fe4f5311236168a109c0
 *               images:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Up to 5 images as evidence
 *     responses:
 *       201:
 *         description: Support ticket created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Support ticket created successfully
 *                 data:
 *                   $ref: '#/components/schemas/SupportTicket'
 *       400:
 *         description: Bad request
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Booking not found
 */
router.post('/support-tickets', createSupportTicket);

/**
 * @swagger
 * /support-tickets/user/{userId}:
 *   get:
 *     summary: Get user's support tickets
 *     tags: [Support Tickets]
 *     description: Retrieve all support tickets for a specific user
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *         description: User ID
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [OPEN, IN_PROGRESS, RESOLVED, CLOSED]
 *         description: Filter by status
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Page number
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Items per page
 *     responses:
 *       200:
 *         description: List of user's support tickets
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SupportTicket'
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                     limit:
 *                       type: integer
 *                     total:
 *                       type: integer
 *                     pages:
 *                       type: integer
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 */
router.get('/support-tickets/user/:userId', getUserSupportTickets);

/**
 * @swagger
 * /support-tickets/{id}:
 *   get:
 *     summary: Get a support ticket by ID
 *     tags: [Support Tickets]
 *     description: Retrieve a single support ticket by its ID
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Support ticket ID
 *     responses:
 *       200:
 *         description: Support ticket details
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/SupportTicket'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Ticket not found
 */
router.get('/support-tickets/:id', getSupportTicketById);

module.exports = router;
