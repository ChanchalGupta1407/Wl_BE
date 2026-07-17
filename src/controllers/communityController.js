const VenuePresence = require('../models/venuePresence');
const Connection = require('../models/connection');
const Conversation = require('../models/conversation');
const User = require('../models/user');
const CommunityPost = require('../models/communityPost');
const Booking = require('../models/booking');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { createAndQueueNotification } = require('../services/notificationService');
const { emitPresenceUpdate, emitConnectionEvent } = require('../utils/socketService');
const logger = require('../utils/logger');

// ─── Constants ───────────────────────────────────────────────────────────────
const DAILY_CONNECTION_LIMIT = 20;
const REGULAR_THRESHOLD = 3; // visits in past 30 days to qualify as "Regular"
const COMMUNITY_SELECT_FIELDS =
  'name designation company profile_img photoURL role linkedin website bio';

/**
 * Helper: get UTC midnight for today
 */
function getToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// ═══════════════════════════════════════════════════════════════════════════════
// CHECK-IN / CHECK-OUT
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * POST /api/community/check-in
 * Opt-in to be visible at a venue for today
 * Body: { entityId, bookingId? }
 */
const checkIn = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { entityId, bookingId, isActive = true } = req.body;

    if (!entityId) {
      return res.status(400).json({ success: false, message: 'entityId is required' });
    }

    const today = getToday();

    // Upsert: one presence record per user per venue per day
    const presence = await VenuePresence.findOneAndUpdate(
      { userId, entityId, date: today },
      {
        $set: { isActive, checkedOutAt: isActive ? null : new Date() },
        $setOnInsert: { bookingId: bookingId || null, checkedInAt: new Date() },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    // Populate user info for the real-time presence broadcast
    const user = await User.findById(userId).select(COMMUNITY_SELECT_FIELDS).lean();

    emitPresenceUpdate(entityId, {
      action: 'checkedIn',
      user: { ...user, _id: userId },
      presenceId: presence._id,
    });

    return res.status(200).json({ success: true, data: presence });
  } catch (error) {
    // Handle duplicate key errors gracefully (race condition on upsert)
    if (error.code === 11000) {
      return res
        .status(200)
        .json({ success: true, message: 'Already checked in at this venue today' });
    }
    logger.error('Community check-in error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * DELETE /api/community/check-out
 * Opt-out from venue visibility
 * Body: { entityId }
 */
const checkOut = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { entityId } = req.body;

    if (!entityId) {
      return res.status(400).json({ success: false, message: 'entityId is required' });
    }

    const today = getToday();

    const presence = await VenuePresence.findOneAndUpdate(
      { userId, entityId, date: today, isActive: true },
      { $set: { isActive: false, checkedOutAt: new Date() } },
      { new: true },
    );

    if (!presence) {
      return res
        .status(404)
        .json({ success: false, message: 'No active check-in found at this venue' });
    }

    emitPresenceUpdate(entityId, {
      action: 'checkedOut',
      userId,
      presenceId: presence._id,
    });

    return res.status(200).json({ success: true, data: presence });
  } catch (error) {
    logger.error('Community check-out error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// PEOPLE AT VENUE
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/community/venue/:venueId/people
 * Returns users currently at the venue and regulars (≥3 visits in 30 days)
 */
const getPeopleAtVenue = async (req, res) => {
  try {
    const { venueId } = req.params;
    const currentUserId = req.user.user_id;
    const today = getToday();
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const todayStart = new Date(today);
    const todayEnd = new Date(todayStart);
    todayEnd.setDate(todayEnd.getDate() + 1);

    // 1. People here today (active check-ins + todays bookings)
    const allPresencesToday = await VenuePresence.find({
      entityId: venueId,
      date: today,
    })
      .populate('userId', COMMUNITY_SELECT_FIELDS)
      .lean();

    const activePresences = allPresencesToday.filter((p) => p.isActive === true);
    const optedOutIds = new Set(
      allPresencesToday
        .filter((p) => p.isActive === false && p.userId)
        .map((p) => p.userId._id.toString()),
    );

    const todaysBookings = await Booking.find({
      entity_id: venueId,
      booking_status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
      starts_at: { $lt: todayEnd },
      ends_at: { $gt: todayStart },
    })
      .populate('user_id', COMMUNITY_SELECT_FIELDS)
      .lean();

    const hereNowMap = new Map();

    activePresences.forEach((p) => {
      if (p.userId) {
        hereNowMap.set(p.userId._id.toString(), {
          ...p.userId,
          isHereNow: true,
          checkedInAt: p.checkedInAt || todayStart,
        });
      }
    });

    todaysBookings.forEach((b) => {
      if (
        b.user_id &&
        !optedOutIds.has(b.user_id._id.toString()) &&
        !hereNowMap.has(b.user_id._id.toString())
      ) {
        hereNowMap.set(b.user_id._id.toString(), {
          ...b.user_id,
          isHereNow: true,
          checkedInAt: b.starts_at || todayStart,
        });
      }
    });

    const isCurrentUserActive = hereNowMap.has(currentUserId.toString());
    const hereNowUsers = Array.from(hereNowMap.values());

    // 2. Regulars: users with ≥ REGULAR_THRESHOLD visits in the past 30 days
    const regularsAgg = await VenuePresence.aggregate([
      {
        $match: {
          entityId: require('mongoose').Types.ObjectId.createFromHexString(venueId),
          date: { $gte: thirtyDaysAgo },
        },
      },
      {
        $group: {
          _id: '$userId',
          visitCount: { $sum: 1 },
        },
      },
      {
        $match: { visitCount: { $gte: REGULAR_THRESHOLD } },
      },
      { $sort: { visitCount: -1 } },
      { $limit: 50 },
    ]);

    const regularUserIds = regularsAgg.map((r) => r._id);
    const hereNowIds = hereNowUsers.map((u) => u._id.toString());

    // Fetch regular users not already in "here now" list and not the current user
    const regularsToFetch = regularUserIds.filter(
      (id) => id.toString() !== currentUserId.toString() && !hereNowIds.includes(id.toString()),
    );

    // Get users who opted out of regulars for this venue or globally
    const regularUsersData = await User.find({
      _id: { $in: regularsToFetch },
      'communitySettings.hideMyRegularStatus': { $ne: true },
      'communitySettings.regularsOptOut': {
        $ne: require('mongoose').Types.ObjectId.createFromHexString(venueId),
      },
    })
      .select(COMMUNITY_SELECT_FIELDS)
      .lean();

    // Merge visit counts
    const visitCountMap = {};
    regularsAgg.forEach((r) => {
      visitCountMap[r._id.toString()] = r.visitCount;
    });

    const regulars = regularUsersData.map((u) => ({
      ...u,
      isHereNow: false,
      visitCount: visitCountMap[u._id.toString()] || 0,
    }));

    // Also add visitCount to hereNow users if they're regulars
    hereNowUsers.forEach((u) => {
      if (visitCountMap[u._id.toString()]) {
        u.visitCount = visitCountMap[u._id.toString()];
      }
    });

    // 3. Check existing connections for the current user to show connection status
    const allUserIds = [...hereNowUsers, ...regulars].map((u) => u._id);
    const existingConnections = await Connection.find({
      $or: [
        { fromUser: currentUserId, toUser: { $in: allUserIds } },
        { toUser: currentUserId, fromUser: { $in: allUserIds } },
      ],
    })
      .select('fromUser toUser status')
      .lean();

    const connectionMap = {};
    existingConnections.forEach((c) => {
      const otherUser =
        c.fromUser.toString() === currentUserId.toString()
          ? c.toUser.toString()
          : c.fromUser.toString();
      connectionMap[otherUser] = c.status;
    });

    // Attach connection status to each user
    const addConnectionStatus = (user) => ({
      ...user,
      connectionStatus: connectionMap[user._id.toString()] || null,
    });

    const hereNowResult = hereNowUsers.map(addConnectionStatus);
    const regularsResult = regulars.map(addConnectionStatus);

    return res.status(200).json({
      success: true,
      data: {
        isCurrentUserActive,
        hereNow: hereNowResult,
        regulars: regularsResult,
        totalHereNow: hereNowResult.length,
        totalRegulars: regularsResult.length,
      },
    });
  } catch (error) {
    logger.error('Get people at venue error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// CONNECTION REQUESTS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * POST /api/community/connect
 * Send a connection interest request
 * Body: { toUserId, venueId? }
 */
const sendConnectionRequest = async (req, res) => {
  try {
    const fromUser = req.user.user_id;
    const { toUserId, venueId } = req.body;

    if (!toUserId) {
      return res.status(400).json({ success: false, message: 'toUserId is required' });
    }

    if (fromUser.toString() === toUserId.toString()) {
      return res.status(400).json({ success: false, message: 'Cannot connect with yourself' });
    }

    // Check for existing connection in either direction
    const existing = await Connection.findOne({
      $or: [
        { fromUser, toUser: toUserId },
        { fromUser: toUserId, toUser: fromUser },
      ],
    }).lean();

    if (existing) {
      if (existing.status === 'blocked') {
        return res
          .status(403)
          .json({ success: false, message: 'Unable to send connection request' });
      }
      return res.status(409).json({
        success: false,
        message: 'Connection request already exists',
        data: { status: existing.status },
      });
    }

    // Rate limit: max DAILY_CONNECTION_LIMIT requests per day
    const startOfDay = getToday();
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);

    const todayCount = await Connection.countDocuments({
      fromUser,
      createdAt: { $gte: startOfDay, $lt: endOfDay },
    });

    if (todayCount >= DAILY_CONNECTION_LIMIT) {
      return res.status(429).json({
        success: false,
        message: `Daily connection request limit (${DAILY_CONNECTION_LIMIT}) reached. Try again tomorrow.`,
      });
    }

    // Create connection
    const connection = await Connection.create({
      fromUser,
      toUser: toUserId,
      venueId: venueId || null,
      status: 'pending',
    });

    // Notify the target user
    const fromUserData = await User.findById(fromUser)
      .select('name designation company profile_img')
      .lean();

    try {
      await createAndQueueNotification(
        toUserId,
        NOTIFICATION_TYPES.COMMUNITY_CONNECTION_REQUEST,
        'community_connection_request',
        { fromUserName: fromUserData?.name || 'Someone' },
        'New Connection Interest',
        `${fromUserData?.name || 'Someone'} wants to connect with you!`,
        {
          connectionId: connection._id.toString(),
          fromUserId: fromUser.toString(),
          url: '/booking/networking',
        },
      );
    } catch (notifError) {
      logger.error('Failed to send connection notification:', notifError);
      // Don't fail the request if notification fails
    }

    // Real-time notification
    emitConnectionEvent(toUserId, 'connectionRequest', {
      connection: { ...connection.toObject(), fromUser: fromUserData },
    });

    return res.status(201).json({ success: true, data: connection });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Connection request already exists',
      });
    }
    logger.error('Send connection request error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * PUT /api/community/connect/:connectionId/respond
 * Accept or ignore a connection request
 * Body: { action: 'accept' | 'ignore' }
 */
const respondToConnection = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { connectionId } = req.params;
    const { action } = req.body;

    if (!['accept', 'ignore'].includes(action)) {
      return res
        .status(400)
        .json({ success: false, message: "action must be 'accept' or 'ignore'" });
    }

    const connection = await Connection.findById(connectionId);

    if (!connection) {
      return res.status(404).json({ success: false, message: 'Connection not found' });
    }

    // Only the recipient can respond
    if (connection.toUser.toString() !== userId.toString()) {
      return res.status(403).json({ success: false, message: 'Only the recipient can respond' });
    }

    if (connection.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: `Connection already ${connection.status}`,
      });
    }

    if (action === 'accept') {
      // Find existing 1-on-1 Conversation or create a new one
      let conversation = await Conversation.findOne({
        type: 'individual',
        participants: { $all: [connection.fromUser, connection.toUser], $size: 2 },
      });

      if (!conversation) {
        conversation = await Conversation.create({
          participants: [connection.fromUser, connection.toUser],
          type: 'individual',
        });
      }

      connection.status = 'accepted';
      connection.conversationId = conversation._id;
      connection.respondedAt = new Date();
      await connection.save();

      // Notify the sender that their request was accepted
      const toUserData = await User.findById(userId)
        .select('name designation company profile_img')
        .lean();

      try {
        await createAndQueueNotification(
          connection.fromUser,
          NOTIFICATION_TYPES.COMMUNITY_CONNECTION_ACCEPTED,
          'community_connection_accepted',
          { toUserName: toUserData?.name || 'Someone' },
          'Connection Accepted!',
          `${toUserData?.name || 'Someone'} accepted your connection request!`,
          {
            connectionId: connection._id.toString(),
            conversationId: conversation._id.toString(),
            url: '/booking/networking',
          },
        );
      } catch (notifError) {
        logger.error('Failed to send connection accepted notification:', notifError);
      }

      emitConnectionEvent(connection.fromUser, 'connectionAccepted', {
        connection: { ...connection.toObject(), toUser: toUserData },
        conversationId: conversation._id,
      });

      return res.status(200).json({
        success: true,
        data: { connection, conversationId: conversation._id },
      });
    } else {
      // ignore
      connection.status = 'ignored';
      connection.respondedAt = new Date();
      await connection.save();

      return res.status(200).json({ success: true, data: connection });
    }
  } catch (error) {
    logger.error('Respond to connection error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * GET /api/community/connections
 * Get the current user's connections
 * Query: ?type=sent|received|accepted (defaults to all)
 */
const getConnections = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { type } = req.query;

    let filter = {};

    switch (type) {
      case 'sent':
        filter = { fromUser: userId };
        break;
      case 'received':
      case 'pending': // Alias for received pending requests
        filter = { toUser: userId, status: 'pending' };
        break;
      case 'accepted':
        filter = {
          $or: [{ fromUser: userId }, { toUser: userId }],
          status: 'accepted',
        };
        break;
      default:
        filter = {
          $or: [{ fromUser: userId }, { toUser: userId }],
          status: { $ne: 'blocked' },
        };
    }

    const connections = await Connection.find(filter)
      .populate('fromUser', COMMUNITY_SELECT_FIELDS)
      .populate('toUser', COMMUNITY_SELECT_FIELDS)
      .populate('venueId', 'name business_name')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    // Always return counts for badge indicators regardless of the current filter
    const [pendingCount, sentCount, acceptedCount] = await Promise.all([
      Connection.countDocuments({ toUser: userId, status: 'pending' }),
      Connection.countDocuments({ fromUser: userId }),
      Connection.countDocuments({
        $or: [{ fromUser: userId }, { toUser: userId }],
        status: 'accepted',
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: connections,
      counts: {
        pending: pendingCount,
        sent: sentCount,
        accepted: acceptedCount,
      },
    });
  } catch (error) {
    logger.error('Get connections error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// BLOCK & REPORT
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * PUT /api/community/connect/:connectionId/block
 * Block a user (prevents future requests in both directions)
 */
const blockConnection = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { connectionId } = req.params;

    const connection = await Connection.findById(connectionId);

    if (!connection) {
      return res.status(404).json({ success: false, message: 'Connection not found' });
    }

    // Either party can block
    if (
      connection.fromUser.toString() !== userId.toString() &&
      connection.toUser.toString() !== userId.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    connection.status = 'blocked';
    connection.respondedAt = new Date();
    await connection.save();

    return res.status(200).json({ success: true, message: 'User blocked successfully' });
  } catch (error) {
    logger.error('Block connection error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * PUT /api/community/connect/:connectionId/report
 * Report a user for abuse
 * Body: { reason }
 */
const reportConnection = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { connectionId } = req.params;
    const { reason } = req.body;

    if (!reason || reason.trim().length === 0) {
      return res.status(400).json({ success: false, message: 'reason is required' });
    }

    const connection = await Connection.findById(connectionId);

    if (!connection) {
      return res.status(404).json({ success: false, message: 'Connection not found' });
    }

    // Either party can report
    if (
      connection.fromUser.toString() !== userId.toString() &&
      connection.toUser.toString() !== userId.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }

    connection.reportReason = reason.trim();
    await connection.save();

    return res.status(200).json({ success: true, message: 'Report submitted successfully' });
  } catch (error) {
    logger.error('Report connection error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN: ABUSE METRICS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/community/admin/abuse-metrics
 * Admin only: basic abuse stats
 */
const getAbuseMetrics = async (req, res) => {
  try {
    const [reportedCount, blockedCount, topSenders] = await Promise.all([
      Connection.countDocuments({ reportReason: { $ne: null } }),
      Connection.countDocuments({ status: 'blocked' }),
      Connection.aggregate([
        {
          $match: {
            createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
          },
        },
        { $group: { _id: '$fromUser', requestCount: { $sum: 1 } } },
        { $sort: { requestCount: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: '_id',
            as: 'user',
            pipeline: [{ $project: { name: 1, email: 1, role: 1 } }],
          },
        },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      ]),
    ]);

    return res.status(200).json({
      success: true,
      data: { reportedCount, blockedCount, topSenders },
    });
  } catch (error) {
    logger.error('Abuse metrics error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// COMMUNITY POSTS (FEED)
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/community/venue/:venueId/posts
 * Returns recent community posts for a venue
 */
const getCommunityPosts = async (req, res) => {
  try {
    const { venueId } = req.params;
    const { page = 1, limit = 20 } = req.query;

    const query = venueId === 'global' ? { isGlobal: true } : { entity: venueId };

    const posts = await CommunityPost.find(query)
      .populate('author', COMMUNITY_SELECT_FIELDS)
      .populate('entity', 'name business_name address')
      .populate('comments.author', COMMUNITY_SELECT_FIELDS)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    const total = await CommunityPost.countDocuments(query);

    return res.status(200).json({
      success: true,
      data: posts,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logger.error('Get community posts error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * GET /api/community/posts/global
 * Returns recent community posts from all venues
 */
const getGlobalPosts = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;

    const posts = await CommunityPost.find({})
      .populate('author', COMMUNITY_SELECT_FIELDS)
      .populate('entity', 'name business_name address')
      .populate('comments.author', COMMUNITY_SELECT_FIELDS)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    const total = await CommunityPost.countDocuments({});

    return res.status(200).json({
      success: true,
      data: posts,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logger.error('Get global posts error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * GET /api/community/posts/me
 * Returns the current user's community posts
 */
const getMyPosts = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { page = 1, limit = 20 } = req.query;

    const posts = await CommunityPost.find({ author: userId })
      .populate('author', COMMUNITY_SELECT_FIELDS)
      .populate('entity', 'name business_name address')
      .populate('comments.author', COMMUNITY_SELECT_FIELDS)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    const total = await CommunityPost.countDocuments({ author: userId });

    return res.status(200).json({
      success: true,
      data: posts,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logger.error('Get my posts error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * POST /api/community/venue/:venueId/posts
 * Create a new community post
 * Body: { content, images, tags }
 */
const createCommunityPost = async (req, res) => {
  try {
    const { venueId } = req.params;
    const userId = req.user.user_id;
    const { content, images = [], tags = [], poll, isGlobal } = req.body;

    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      return res.status(400).json({ success: false, message: 'Post content is required' });
    }

    const postData = {
      content: content.trim(),
      author: userId,
      images,
      tags,
      isGlobal: isGlobal || venueId === 'global',
    };

    if (venueId && venueId !== 'global' && venueId !== 'undefined') {
      postData.entity = venueId;
    }

    if (poll && poll.question && Array.isArray(poll.options)) {
      postData.poll = {
        question: poll.question,
        options: poll.options.map((opt) => ({ text: opt, votes: [] })),
        expiresAt: poll.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000), // Default 24h
      };
    }

    const post = await CommunityPost.create(postData);

    const populatedPost = await CommunityPost.findById(post._id)
      .populate('author', COMMUNITY_SELECT_FIELDS)
      .lean();

    return res.status(201).json({ success: true, data: populatedPost });
  } catch (error) {
    logger.error('Create community post error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

/**
 * PUT /api/community/posts/:postId/vote
 * Vote in a poll
 * Body: { optionId }
 */
const voteInPoll = async (req, res) => {
  try {
    const { postId } = req.params;
    const userId = req.user.user_id;
    const { optionId } = req.body;

    const post = await CommunityPost.findById(postId);
    if (!post || !post.poll) {
      return res.status(404).json({ success: false, message: 'Poll not found' });
    }

    if (post.poll.expiresAt && new Date() > new Date(post.poll.expiresAt)) {
      return res.status(400).json({ success: false, message: 'This poll has expired' });
    }

    // Check if user already voted in this poll
    const alreadyVoted = post.poll.options.some((opt) => opt.votes.includes(userId));
    if (alreadyVoted) {
      return res.status(400).json({ success: false, message: 'Already voted in this poll' });
    }

    // Find the option and add the vote
    const option = post.poll.options.id(optionId);
    if (!option) {
      return res.status(404).json({ success: false, message: 'Option not found' });
    }

    option.votes.push(userId);
    await post.save();

    return res.status(200).json({ success: true, data: post });
  } catch (error) {
    logger.error('Vote in poll error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
// ENTITY GROUP CHAT
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * GET /api/community/venue/:venueId/chat
 * Get or automatically create the main group chat for an entity
 */
const getEntityGroupChat = async (req, res) => {
  try {
    const { venueId } = req.params;
    const userId = req.user.user_id;

    // We use a specific naming convention to identify the entity's global chat
    // Note: In a full implementation, you might want to link this to the Entity model directly.
    const chatName = `EntityChat_${venueId}`;

    let conversation = await Conversation.findOne({ name: chatName, type: 'group' });

    if (!conversation) {
      // Create it if it doesn't exist. Let's make the first user the admin for now (or a system admin).
      conversation = await Conversation.create({
        participants: [userId],
        type: 'group',
        name: chatName,
        admin: userId,
      });
    } else {
      // Ensure current user is in participants
      if (!conversation.participants.includes(userId)) {
        conversation.participants.push(userId);
        await conversation.save();
      }
    }

    return res.status(200).json({ success: true, data: { conversationId: conversation._id } });
  } catch (error) {
    logger.error('Get entity group chat error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = {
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
};
