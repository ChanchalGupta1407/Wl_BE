const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const { gateByTierOrBooking, gateByPlanCapability } = require('../middlewares/subscriptionAuth');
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
  getCommunityPosts,
  createCommunityPost,
  getEntityGroupChat,
  voteInPoll,
  getGlobalPosts,
  getMyPosts,
  likePost,
  addComment,
  deleteComment,
  updateCommunityPost,
  deleteCommunityPost,
  getMutualConnections,
  discoverPeople,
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
router.get('/venue/:venueId/people', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), getPeopleAtVenue);

// ─── Feed (Posts) ───────────────────────────────────────────────────────────

/**
 * @swagger
 * /community/venue/{venueId}/posts:
 *   get:
 *     summary: Get community posts for a venue
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: venueId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of posts
 *       500:
 *         description: Internal server error
 */
router.get('/venue/:venueId/posts', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), getCommunityPosts);

/**
 * @swagger
 * /community/posts/global:
 *   get:
 *     summary: Get all community posts globally
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Global posts
 */
router.get('/posts/global', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), getGlobalPosts);

/**
 * @swagger
 * /community/posts/me:
 *   get:
 *     summary: Get my community posts
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: My posts
 */
router.get('/posts/me', getMyPosts);

/**
 * @swagger
 * /community/venue/{venueId}/posts:
 *   post:
 *     summary: Create a community post for a venue
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: venueId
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
 *               - content
 *             properties:
 *               content:
 *                 type: string
 *               images:
 *                 type: array
 *                 items:
 *                   type: string
 *               tags:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       201:
 *         description: Post created
 *       400:
 *         description: Bad request
 *       500:
 *         description: Internal server error
 */
router.post('/venue/:venueId/posts', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), createCommunityPost);

/**
 * @swagger
 * /community/posts/{postId}:
 *   put:
 *     summary: Edit a community post
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.put('/posts/:postId', updateCommunityPost);

/**
 * @swagger
 * /community/posts/{postId}:
 *   delete:
 *     summary: Delete a community post
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.delete('/posts/:postId', deleteCommunityPost);

/**
 * @swagger
 * /community/posts/{postId}/like:
 *   put:
 *     summary: Toggle like on a community post
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.put('/posts/:postId/like', likePost);

/**
 * @swagger
 * /community/posts/{postId}/comments:
 *   post:
 *     summary: Add a comment to a community post
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.post('/posts/:postId/comments', addComment);

/**
 * @swagger
 * /community/posts/{postId}/comments/{commentId}:
 *   delete:
 *     summary: Delete a comment from a community post
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.delete('/posts/:postId/comments/:commentId', deleteComment);

/**
 * @swagger
 * /community/posts/{postId}/vote:
 *   put:
 *     summary: Vote in a community poll
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: postId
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
 *               - optionId
 *             properties:
 *               optionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Vote recorded
 *       400:
 *         description: Already voted
 *       404:
 *         description: Poll not found
 *       500:
 *         description: Internal server error
 */
router.put('/posts/:postId/vote', voteInPoll);

// ─── Entity Group Chat ──────────────────────────────────────────────────────

/**
 * @swagger
 * /community/venue/{venueId}/chat:
 *   get:
 *     summary: Get or create the main group chat for an entity
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: venueId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Conversation ID
 *       500:
 *         description: Internal server error
 */
router.get('/venue/:venueId/chat', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), getEntityGroupChat);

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
router.post('/connect', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), sendConnectionRequest);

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
router.put('/connect/:connectionId/respond', gateByPlanCapability('canAccessNetworking', { minTier: 2 }), respondToConnection);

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

/**
 * @swagger
 * /community/connections/{targetUserId}/mutual:
 *   get:
 *     summary: Get mutual connections with another user
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.get('/connections/:targetUserId/mutual', getMutualConnections);

/**
 * @swagger
 * /community/discover:
 *   get:
 *     summary: Discover people to connect with
 *     tags: [Community]
 *     security:
 *       - bearerAuth: []
 */
router.get('/discover', discoverPeople);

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
