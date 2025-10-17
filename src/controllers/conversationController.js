const Conversation = require('../models/conversation');
const Message = require('../models/message');
const User = require('../models/user');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');
const logger = require('../utils/logger');

/**
 * @description Creates a new conversation.
 * @route POST /api/conversations
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const createConversation = asyncErrorHandler(async (req, res) => {
  const { participantIds, type, name } = req.body;
  const userId = req.user.user_id;

  if (!participantIds || !Array.isArray(participantIds) || participantIds.length < 1) {
    return error(res, 400, 'Participant IDs are required.');
  }

  // Ensure all participant IDs are valid ObjectIds
  if (!participantIds.every((id) => isValidObjectId(id))) {
    return error(res, 400, 'Invalid participant ID(s) provided.');
  }

  // Add the current user to participants if not already included
  const allParticipants = [...new Set([...participantIds, userId.toString()])];

  // Check if all participants exist
  const existingUsers = await User.find({ _id: { $in: allParticipants } });
  if (existingUsers.length !== allParticipants.length) {
    return error(res, 400, 'One or more participants not found.');
  }

  // For individual chats, check if a conversation already exists
  if (type === 'individual' && allParticipants.length === 2) {
    const existingConversation = await Conversation.findOne({
      type: 'individual',
      participants: { $all: allParticipants, $size: 2 },
    });
    if (existingConversation) {
      return success(res, 200, 'Conversation already exists.', { body: existingConversation });
    }
  }

  const newConversation = new Conversation({
    participants: allParticipants,
    type: type || 'individual',
    name: type === 'group' ? name : undefined, // Only set name for group chats
    admin: type === 'group' ? userId : undefined, // Only set admin for group chats
  });

  await newConversation.save();
  await newConversation.populate('participants', 'name profile_img');

  success(res, 201, 'Conversation created successfully.', { body: newConversation });
});

/**
 * @description Gets all conversations for the authenticated user.
 * @route GET /api/conversations
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getUserConversationsRest = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  let conversations = await Conversation.find({ participants: userId })
    .populate('participants', 'name profile_img')
    .populate('lastMessage')
    .sort({ updatedAt: -1 })
    .lean(); // Use .lean() for better performance when adding custom fields

  for (let i = 0; i < conversations.length; i++) {
    const unreadCount = await Message.countDocuments({
      conversation: conversations[i]._id,
      sender: { $ne: userId }, // Don't count messages sent by the current user as unread
      readBy: { $ne: userId }, // Message not read by the current user
    });
    conversations[i].unreadCount = unreadCount;
  }

  success(res, 200, 'User conversations fetched successfully.', { body: conversations });
});

/**
 * @description Gets a single conversation by ID.
 * @route GET /api/conversations/:conversationId
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getConversationById = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  const conversation = await Conversation.findOne({ _id: conversationId, participants: userId })
    .populate('participants', 'name profile_img')
    .populate({
      path: 'lastMessage',
      populate: { path: 'sender', select: 'name profile_img' },
    });

  if (!conversation) {
    return error(res, 404, 'Conversation not found or user not a participant.');
  }

  success(res, 200, 'Conversation fetched successfully.', { body: conversation });
});

/**
 * @description Adds participants to an existing conversation (for group chats).
 * @route PUT /api/conversations/:conversationId/participants
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const addParticipants = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const { newParticipantIds } = req.body;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  if (!newParticipantIds || !Array.isArray(newParticipantIds) || newParticipantIds.length < 1) {
    return error(res, 400, 'New participant IDs are required.');
  }

  if (!newParticipantIds.every((id) => isValidObjectId(id))) {
    return error(res, 400, 'Invalid new participant ID(s) provided.');
  }

  const conversation = await Conversation.findById(conversationId);

  if (!conversation) {
    return error(res, 404, 'Conversation not found.');
  }

  // Only admin or owner of the conversation can add participants (or implement other logic)
  if (
    conversation.type === 'group' &&
    conversation.admin &&
    conversation.admin.toString() !== userId.toString()
  ) {
    return error(res, 403, 'Only the conversation admin can add participants.');
  }

  // Ensure the current user is a participant
  if (!conversation.participants.includes(userId)) {
    return error(res, 403, 'User is not a participant of this conversation.');
  }

  const existingParticipants = conversation.participants.map((p) => p.toString());
  const participantsToAdd = newParticipantIds.filter((id) => !existingParticipants.includes(id));

  if (participantsToAdd.length === 0) {
    return success(res, 200, 'All provided users are already participants.', {
      body: conversation,
    });
  }

  // Check if new participants exist
  const existingUsers = await User.find({ _id: { $in: participantsToAdd } });
  if (existingUsers.length !== participantsToAdd.length) {
    return error(res, 400, 'One or more new participants not found.');
  }

  conversation.participants.push(...participantsToAdd);
  await conversation.save();
  await conversation.populate('participants', 'name profile_img');

  success(res, 200, 'Participants added successfully.', { body: conversation });
});

/**
 * @description Marks messages in a conversation as read for the authenticated user.
 * @route PUT /api/conversations/:conversationId/read
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const markMessagesAsRead = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  // Find all unread messages in the conversation for this user
  await Message.updateMany(
    { conversation: conversationId, readBy: { $ne: userId } },
    { $addToSet: { readBy: userId } },
  );

  success(res, 200, 'Messages marked as read.');
});

/**
 * @description Removes a participant from an existing conversation (for group chats).
 * @route DELETE /api/conversations/:conversationId/participants/:participantId
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const removeParticipant = asyncErrorHandler(async (req, res) => {
  const { conversationId, participantId } = req.params;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId) || !isValidObjectId(participantId)) {
    return error(res, 400, 'Invalid Conversation ID or Participant ID.');
  }

  const conversation = await Conversation.findById(conversationId);

  if (!conversation) {
    return error(res, 404, 'Conversation not found.');
  }

  // Only admin or owner of the conversation can remove participants (or implement other logic)
  if (
    conversation.type === 'group' &&
    conversation.admin &&
    conversation.admin.toString() !== userId.toString()
  ) {
    return error(res, 403, 'Only the conversation admin can remove participants.');
  }

  // Ensure the participant to be removed is actually in the conversation
  if (!conversation.participants.includes(participantId)) {
    return error(res, 400, 'Participant not found in this conversation.');
  }

  // Prevent removing the last participant or the admin if it's a group chat
  if (conversation.type === 'group' && conversation.participants.length === 1) {
    return error(res, 400, 'Cannot remove the last participant from a group chat.');
  }
  if (conversation.type === 'group' && conversation.admin.toString() === participantId.toString()) {
    return error(res, 400, 'Cannot remove the admin of a group chat.');
  }

  conversation.participants = conversation.participants.filter(
    (p) => p.toString() !== participantId.toString(),
  );
  await conversation.save();
  await conversation.populate('participants', 'name profile_img');

  success(res, 200, 'Participant removed successfully.', { body: conversation });
});

/**
 * @description Renames a group conversation.
 * @route PUT /api/conversations/:conversationId/rename
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const renameConversation = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const { name } = req.body;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return error(res, 400, 'New conversation name is required.');
  }

  const conversation = await Conversation.findById(conversationId);

  if (!conversation) {
    return error(res, 404, 'Conversation not found.');
  }

  // Only admin of the group chat can rename it
  if (
    conversation.type !== 'group' ||
    !conversation.admin ||
    conversation.admin.toString() !== userId.toString()
  ) {
    return error(res, 403, 'Only the group admin can rename the conversation.');
  }

  conversation.name = name.trim();
  await conversation.save();

  success(res, 200, 'Conversation renamed successfully.', { body: conversation });
});

/**
 * @description Allows a user to leave a group conversation.
 * @route POST /api/conversations/:conversationId/leave
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const leaveConversation = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.user_id;

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  const conversation = await Conversation.findById(conversationId);

  if (!conversation) {
    return error(res, 404, 'Conversation not found.');
  }

  if (conversation.type !== 'group') {
    return error(res, 400, 'Only group conversations can be left.');
  }

  // Ensure the user is a participant
  if (!conversation.participants.includes(userId)) {
    return error(res, 400, 'User is not a participant of this conversation.');
  }

  // Prevent the admin from leaving if they are the only admin
  if (
    conversation.admin &&
    conversation.admin.toString() === userId.toString() &&
    conversation.participants.length > 1
  ) {
    // If there are other participants, admin should transfer ownership or delete group first
    return error(
      res,
      403,
      'Admin cannot leave a group with other participants. Transfer admin rights or delete the group first.',
    );
  }

  conversation.participants = conversation.participants.filter(
    (p) => p.toString() !== userId.toString(),
  );

  // If the admin leaves and there are no other participants, delete the conversation
  if (conversation.participants.length === 0) {
    await conversation.deleteOne();
    return success(res, 200, 'Conversation deleted as last participant (admin) left.');
  }

  await conversation.save();

  success(res, 200, 'Successfully left the conversation.', { body: conversation });
});

/**
 * @description Gets messages for a specific conversation.
 * @route GET /api/conversations/:conversationId/messages
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getConversationMessages = asyncErrorHandler(async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.user_id;
  const { limit = 50, skip = 0 } = req.query; // For pagination

  if (!isValidObjectId(conversationId)) {
    return error(res, 400, 'Invalid Conversation ID.');
  }

  // Verify user is a participant of the conversation
  const conversation = await Conversation.findOne({ _id: conversationId, participants: userId });
  if (!conversation) {
    return error(res, 404, 'Conversation not found or user not a participant.');
  }

  const messages = await Message.find({ conversation: conversationId })
    .populate('sender', 'name profile_img')
    .sort({ createdAt: -1 }) // Sort by latest first
    .limit(parseInt(limit)); // Use the limit from query, default 50

  success(res, 200, 'Conversation messages fetched successfully.', { body: messages });
});

module.exports = {
  createConversation,
  getUserConversationsRest,
  getConversationById,
  addParticipants,
  markMessagesAsRead,
  removeParticipant,
  renameConversation,
  leaveConversation,
  getConversationMessages, // Export the new function
};
