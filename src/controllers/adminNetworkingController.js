const asyncHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Connection = require('../models/connection');
const Conversation = require('../models/conversation');
const Message = require('../models/message');
const CommunityPost = require('../models/communityPost');
const logger = require('../utils/logger');

/**
 * @description Get all connections across the platform (Admin)
 * @route GET /api/admin/networking/connections
 * @access Private (Admin)
 */
exports.getAllConnections = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status, search } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  
  let filter = {};
  if (status) filter.status = status;

  // We could implement advanced search by joining with Users, 
  // but for a simple implementation, we'll return all and allow frontend filtering 
  // or use basic populate.

  const [connections, total] = await Promise.all([
    Connection.find(filter)
      .populate('fromUser', 'name email profile_img')
      .populate('toUser', 'name email profile_img')
      .populate('venueId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Connection.countDocuments(filter)
  ]);

  success(res, 200, 'Connections fetched successfully', {
    data: connections,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * @description Sever (delete) a connection between two users
 * @route PUT /api/admin/networking/connections/:id/sever
 * @access Private (Admin)
 */
exports.severConnection = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;

  const connection = await Connection.findById(id);
  if (!connection) return error(res, 404, 'Connection not found');

  logger.warn(`Admin ${req.user.user_id} severed connection ${id}. Reason: ${reason || 'None provided'}`);

  // Delete the connection entirely
  await Connection.findByIdAndDelete(id);

  // If there was an associated conversation, we might want to delete it or keep it.
  // We'll leave the conversation intact so users have historical context, 
  // but they won't be able to send new messages if we enforce connection checks.

  success(res, 200, 'Connection severed successfully');
});

/**
 * @description Get all conversations
 * @route GET /api/admin/networking/conversations
 * @access Private (Admin)
 */
exports.getAllConversations = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [conversations, total] = await Promise.all([
    Conversation.find()
      .populate('participants', 'name email profile_img')
      .populate({
        path: 'lastMessage',
        select: 'content sender createdAt',
        populate: { path: 'sender', select: 'name' }
      })
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Conversation.countDocuments()
  ]);

  success(res, 200, 'Conversations fetched successfully', {
    data: conversations,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * @description Get messages for a specific conversation
 * @route GET /api/admin/networking/conversations/:id/messages
 * @access Private (Admin)
 */
exports.getConversationMessages = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 50 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [messages, total] = await Promise.all([
    Message.find({ conversation: id })
      .populate('sender', 'name email profile_img')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Message.countDocuments({ conversation: id })
  ]);

  success(res, 200, 'Messages fetched successfully', {
    data: messages,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * @description Delete/Censor a specific message
 * @route DELETE /api/admin/networking/messages/:id
 * @access Private (Admin)
 */
exports.deleteMessage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const message = await Message.findById(id);
  if (!message) return error(res, 404, 'Message not found');

  // Instead of hard deleting, overwrite the content to preserve chat flow
  message.content = '[This message was removed by an Admin for violating Community Guidelines]';
  await message.save();

  logger.warn(`Admin ${req.user.user_id} censored message ${id}.`);

  success(res, 200, 'Message censored successfully', { data: message });
});

/**
 * @description Get all community posts
 * @route GET /api/admin/networking/community-posts
 * @access Private (Admin)
 */
exports.getAllCommunityPosts = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [posts, total] = await Promise.all([
    CommunityPost.find()
      .populate('author', 'name email profile_img')
      .populate('entity', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    CommunityPost.countDocuments()
  ]);

  success(res, 200, 'Community posts fetched successfully', {
    data: posts,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit))
    }
  });
});

/**
 * @description Delete a community post
 * @route DELETE /api/admin/networking/community-posts/:id
 * @access Private (Admin)
 */
exports.deleteCommunityPost = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const post = await CommunityPost.findById(id);
  if (!post) return error(res, 404, 'Community post not found');

  await CommunityPost.findByIdAndDelete(id);

  logger.warn(`Admin ${req.user.user_id} deleted community post ${id}.`);

  success(res, 200, 'Community post deleted successfully');
});
