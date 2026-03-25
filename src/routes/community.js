const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const {
  checkIn,
  checkOut,
  getPeopleAtVenue,
  sendConnectionRequest,
  respondToConnection,
  getConnections,
  blockConnection,
  reportConnection,
  getAbuseMetrics,
} = require('../controllers/communityController');

/**
 * @swagger
 * tags:
 *   name: Community
 *   description: Venue community, presence, and connection management
 */

// ─── Presence (Check-in / Check-out) ────────────────────────────────────────

/**
 * @swagger
 * /community/check-in:
 *   post:
 *     summary: Check in to a venue (opt-in to visibility)
 *     tags: [Community]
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
 *             properties:
 *               entityId:
 *                 type: string
 *                 description: The venue (Entity) ID
 *               bookingId:
 *                 type: string
 *                 description: Optional booking ID (if auto-prompted)
 *     responses:
 *       200:
 *         description: Checked in successfully
 *       400:
 *         description: Missing entityId
 *       500:
 *         description: Internal server error
 */
router.post('/check-in', checkIn);

/**
 * @swagger
 * /community/check-out:
 *   delete:
 *     summary: Check out from a venue (opt-out of visibility)
 *     tags: [Community]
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
 *             properties:
 *               entityId:
 *                 type: string
 *                 description: The venue (Entity) ID
 *     responses:
 *       200:
 *         description: Checked out successfully
 *       404:
 *         description: No active check-in found
 *       500:
 *         description: Internal server error
 */
router.delete('/check-out', checkOut);

// ─── People at Venue ────────────────────────────────────────────────────────

/**
 * @swagger
 * /community/venue/{venueId}/people:
 *   get:
 *     summary: Get people at a venue (currently here + regulars)
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: venueId
 *         required: true
 *         schema:
 *           type: string
 *         description: The venue (Entity) ID
 *     responses:
 *       200:
 *         description: List of people at the venue
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     hereNow:
 *                       type: array
 *                       items:
 *                         type: object
 *                     regulars:
 *                       type: array
 *                       items:
 *                         type: object
 *       500:
 *         description: Internal server error
 */
router.get('/venue/:venueId/people', getPeopleAtVenue);

// ─── Connection Requests ────────────────────────────────────────────────────

/**
 * @swagger
 * /community/connect:
 *   post:
 *     summary: Send a connection interest request
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - toUserId
 *             properties:
 *               toUserId:
 *                 type: string
 *                 description: ID of the user to connect with
 *               venueId:
 *                 type: string
 *                 description: Optional venue where they discovered each other
 *     responses:
 *       201:
 *         description: Connection request sent
 *       400:
 *         description: Bad request
 *       409:
 *         description: Connection already exists
 *       429:
 *         description: Daily request limit reached
 *       500:
 *         description: Internal server error
 */
router.post('/connect', sendConnectionRequest);

/**
 * @swagger
 * /community/connect/{connectionId}/respond:
 *   put:
 *     summary: Respond to a connection request (accept or ignore)
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: connectionId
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
 *               - action
 *             properties:
 *               action:
 *                 type: string
 *                 enum: [accept, ignore]
 *     responses:
 *       200:
 *         description: Response recorded
 *       400:
 *         description: Invalid action
 *       403:
 *         description: Only recipient can respond
 *       404:
 *         description: Connection not found
 *       500:
 *         description: Internal server error
 */
router.put('/connect/:connectionId/respond', respondToConnection);

/**
 * @swagger
 * /community/connections:
 *   get:
 *     summary: Get my connections
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [sent, received, accepted]
 *         description: Filter by connection type
 *     responses:
 *       200:
 *         description: List of connections
 *       500:
 *         description: Internal server error
 */
router.get('/connections', getConnections);

// ─── Block & Report ─────────────────────────────────────────────────────────

/**
 * @swagger
 * /community/connect/{connectionId}/block:
 *   put:
 *     summary: Block a user
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: connectionId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Blocked
 *       403:
 *         description: Not authorized
 *       404:
 *         description: Connection not found
 */
router.put('/connect/:connectionId/block', blockConnection);

/**
 * @swagger
 * /community/connect/{connectionId}/report:
 *   put:
 *     summary: Report a user for abuse
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: connectionId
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
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *     responses:
 *       200:
 *         description: Reported
 *       400:
 *         description: Reason required
 *       403:
 *         description: Not authorized
 *       404:
 *         description: Connection not found
 */
router.put('/connect/:connectionId/report', reportConnection);

// ─── Admin ──────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /community/admin/abuse-metrics:
 *   get:
 *     summary: Get community abuse metrics (admin only)
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Abuse metrics
 *       403:
 *         description: Not authorized
 */
router.get('/admin/abuse-metrics', authorize('admin'), getAbuseMetrics);

module.exports = router;
