const express = require('express');
const router = express.Router();
const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const { auth } = require('../middlewares/auth');
const { validateRequiredFields } = require('../utils/validationHelpers');

const {
  submitFeedback,
  getFeedbackForEntity,
  replyToFeedback,
  feedbackCountAndRating,
  getFeedbackByBooking,
  getPendingFeedback,
} = require('../controllers/feedback');

// Reusable validators
const validateBookingId = validateObjectId('bookingId', 'Invalid Booking ID');
const validateRestaurantId = validateObjectId('entityId', 'Invalid Venue'); // Using the pre-defined entity validator
const validateFeedbackId = validateObjectId('feedbackId', 'Invalid Feedback ID');

// Check for pending feedback (bookings without feedback)
/**
 * @swagger
 * /api/feedback/pending:
 *   get:
 *     summary: Get pending feedback
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pending feedback retrieved
 */
router.get('/feedback/pending', auth, getPendingFeedback);

// Submit feedback for a booking
/**
 * @swagger
 * tags:
 *   name: Feedback
 *   description: API for managing user feedback and replies
 */

/**
 * @swagger
 * /feedback/booking/{bookingId}:
 *   post:
 *     summary: Submit feedback for a booking
 *     tags: [Feedback]
 *     description: Allows a user to submit feedback for a specific booking.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to submit feedback for.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - feedbackText
 *             properties:
 *               feedbackText:
 *                 type: string
 *                 description: The detailed feedback message.
 *                 example: The service was excellent and the food was delicious.
 *               ratings:
 *                 type: object
 *                 properties:
 *                   workspaceExperience: { type: number, minimum: 1, maximum: 5, example: 5 }
 *                   foodExperience: { type: number, minimum: 1, maximum: 5, example: 4 }
 *                   overallExperience: { type: number, minimum: 1, maximum: 5, example: 5 }
 *     responses:
 *       201:
 *         description: Feedback submitted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Feedback submitted successfully" }
 *                 feedback:
 *                   $ref: '#/components/schemas/Feedback'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Feedback submitted successfully"
 *                   feedback:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     bookingId: "60d0fe4f5311236168a109c1"
 *                     userId: "60d0fe4f5311236168a109c2"
 *                     entityId: "60d0fe4f5311236168a109c3"
 *                     feedbackText: "The service was excellent and the food was delicious."
 *                     ratings:
 *                       workspaceExperience: 5
 *                       foodExperience: 4
 *                       overallExperience: 5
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
 *                   message: "Missing required fields: feedbackText"
 *               InvalidBookingId:
 *                 value:
 *                   success: false
 *                   message: Invalid Booking ID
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to submit feedback for this booking
 *       404:
 *         description: Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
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
 *           fetch('/api/feedback/booking/60d0fe4f5311236168a109c0', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               feedbackText: "The service was excellent and the food was delicious.",
 *               ratings: {
 *                 workspaceExperience: 5,
 *                 foodExperience: 4,
 *                 overallExperience: 5
 *               }
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/feedback/booking/60d0fe4f5311236168a109c0 -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"feedbackText": "The service was excellent and the food was delicious.", "ratings": {"workspaceExperience": 5, "foodExperience": 4, "overallExperience": 5}}'
 * */
router.post(
  '/feedback/booking/:bookingId',
  [
    // auth,
    validateBookingId,
  ],
  submitFeedback,
);

/**
 * @swagger
 * /feedback/{bookingId}:
 *   get:
 *     summary: Get feedback for a specific booking
 *     tags: [Feedback]
 *     description: Retrieves feedback details for a given booking ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to retrieve feedback for.
 *     responses:
 *       200:
 *         description: Feedback details for the booking.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Feedback'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   bookingId: "60d0fe4f5311236168a109c1"
 *                   userId: "60d0fe4f5311236168a109c2"
 *                   entityId: "60d0fe4f5311236168a109c3"
 *                   feedbackText: "The service was excellent and the food was delicious."
 *                   ratings:
 *                     workspaceExperience: 5
 *                     foodExperience: 4
 *                     overallExperience: 5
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to view this feedback
 *       404:
 *         description: Feedback or Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Feedback not found for this booking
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
 *           fetch('/api/feedback/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/feedback/60d0fe4f5311236168a109c0 -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/feedback/:bookingId', validateBookingId, getFeedbackByBooking);

/**
 * @swagger
 * /feedback/entity/{entityId}:
 *   get:
 *     summary: Get all feedback for an entity
 *     tags: [Feedback]
 *     description: Retrieves a list of all feedback submitted for a specific entity, with pagination.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve feedback for.
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         description: Page number for pagination.
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 10
 *         description: Number of feedback entries per page.
 *     responses:
 *       200:
 *         description: A list of feedback entries for the entity.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 totalCount: { type: number, example: 50 }
 *                 currentPage: { type: number, example: 1 }
 *                 totalPages: { type: number, example: 5 }
 *                 feedback:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Feedback'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   totalCount: 50
 *                   currentPage: 1
 *                   totalPages: 5
 *                   feedback:
 *                     - _id: "60d0fe4f5311236168a109c0"
 *                       bookingId: "60d0fe4f5311236168a109c1"
 *                       userId: "60d0fe4f5311236168a109c2"
 *                       entityId: "60d0fe4f5311236168a109c3"
 *                       feedbackText: "Great experience!"
 *                     - _id: "60d0fe4f5311236168a109c4"
 *                       bookingId: "60d0fe4f5311236168a109c5"
 *                       userId: "60d0fe4f5311236168a109c6"
 *                       entityId: "60d0fe4f5311236168a109c3"
 *                       feedbackText: "Food was amazing."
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to view feedback for this entity
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/feedback/entity/60d0fe4f5311236168a109c0?page=1&limit=10', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/feedback/entity/60d0fe4f5311236168a109c0?page=1&limit=10" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/feedback/entity/:entityId', validateRestaurantId, getFeedbackForEntity);

/**
 * @swagger
 * /feedback/{feedbackId}/reply:
 *   post:
 *     summary: Add a reply to feedback
 *     tags: [Feedback]
 *     description: Allows an entity manager or admin to add a reply to a specific feedback entry.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: feedbackId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the feedback to reply to.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - replyText
 *             properties:
 *               replyText:
 *                 type: string
 *                 description: The content of the reply.
 *                 example: Thank you for your valuable feedback!
 *     responses:
 *       201:
 *         description: Reply added successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Reply added successfully" }
 *                 feedback:
 *                   $ref: '#/components/schemas/Feedback'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Reply added successfully"
 *                   feedback:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     bookingId: "60d0fe4f5311236168a109c1"
 *                     userId: "60d0fe4f5311236168a109c2"
 *                     entityId: "60d0fe4f5311236168a109c3"
 *                     feedbackText: "The service was excellent."
 *                     replies:
 *                       - replyText: "Thank you for your valuable feedback!"
 *                         repliedBy: "60d0fe4f5311236168a109c4"
 *                         repliedAt: "2025-11-01T10:00:00.000Z"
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
 *                   message: "Missing required fields: replyText"
 *               InvalidFeedbackId:
 *                 value:
 *                   success: false
 *                   message: Invalid Feedback ID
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to reply to this feedback
 *       404:
 *         description: Feedback not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Feedback not found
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
 *           fetch('/api/feedback/60d0fe4f5311236168a109c0/reply', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               replyText: "Thank you for your valuable feedback!"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/feedback/60d0fe4f5311236168a109c0/reply" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"replyText": "Thank you for your valuable feedback!"}'
 * */
router.post(
  '/feedback/:feedbackId/reply',
  [validateFeedbackId, validateRequiredFields(['replyText'])],
  replyToFeedback,
);

/**
 * @swagger
 * /entity/{entityId}/summary:
 *   get:
 *     summary: Get feedback summary for an entity
 *     tags: [Feedback]
 *     description: Retrieves a summary of feedback, including total count and average rating, for a specific entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve feedback summary for.
 *     responses:
 *       200:
 *         description: Feedback summary for the entity.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 totalFeedbackCount: { type: number, example: 120 }
 *                 averageRating: { type: number, format: float, example: 4.5 }
 *                 # Add more specific summary data as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   totalFeedbackCount: 120
 *                   averageRating: 4.5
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to view feedback summary for this entity
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/entity/60d0fe4f5311236168a109c0/summary', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/entity/60d0fe4f5311236168a109c0/summary" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/entity/:entityId/summary', validateRestaurantId, feedbackCountAndRating);
module.exports = router;
