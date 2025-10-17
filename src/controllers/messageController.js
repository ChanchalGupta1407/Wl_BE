const Conversation = require('../models/conversation');
const Message = require('../models/message');
const User = require('../models/user');
const Organisation = require('../models/organisation');
const logger = require('../utils/logger');

// Helper to emit messages to conversation participants
const emitMessageToParticipants = async (io, conversationId, event, payload) => {
  const conversation = await Conversation.findById(conversationId).populate('participants');
  if (conversation) {
    conversation.participants.forEach((participant) => {
      logger.info(
        `Emitting event '${event}' to participant ${participant._id.toString()} for conversation ${conversationId}`,
      );
      io.to(participant._id.toString()).emit(event, payload);
    });
  } else {
    logger.warn(`Conversation ${conversationId} not found for emitting message.`);
  }
};

const sendMessage = async (socket, data) => {
  try {
    const { conversationId, content, clientId } = data;
    const senderId = socket.user.user_id;

    if (!conversationId || !content) {
      logger.error('sendMessage: Missing conversationId or content.');
      socket.emit('messageError', { message: 'Conversation ID and content are required.' });
      return;
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation || !conversation.participants.includes(senderId)) {
      logger.error(
        `sendMessage: Conversation ${conversationId} not found or user ${senderId} not a participant.`,
      );
      socket.emit('messageError', { message: 'Conversation not found or user not a participant.' });
      return;
    }

    const newMessage = new Message({
      conversation: conversationId,
      sender: senderId,
      content,
    });
    logger.info('sendMessage: New message object created.', newMessage);

    await newMessage.save();
    logger.info('sendMessage: Message saved to DB.');

    // Update lastMessage in conversation
    conversation.lastMessage = newMessage._id;
    await conversation.save();
    logger.info('sendMessage: Conversation lastMessage updated.');

    // Populate sender for emission
    const populatedMessageDoc = await newMessage.populate('sender', 'name profile_img');
    const populatedMessage = { ...populatedMessageDoc.toObject(), clientId };
    logger.info('sendMessage: Populated message for emission.', populatedMessage);

    // Emit message to all participants in the conversation
    emitMessageToParticipants(socket.server, conversationId, 'receiveMessage', populatedMessage);
    logger.info('sendMessage: Message emitted to participants successfully.');
  } catch (error) {
    logger.error('Error sending message:', error);
    socket.emit('messageError', { message: 'Failed to send message.' });
  }
};

const joinConversation = async (socket, conversationId) => {
  try {
    const userId = socket.user.user_id;
    const conversation = await Conversation.findById(conversationId);

    if (!conversation || !conversation.participants.includes(userId)) {
      socket.emit('conversationError', {
        message: 'Conversation not found or user not a participant.',
      });
      return;
    }

    // Join the socket.io room for this conversation
    socket.join(conversationId.toString());
    socket.emit('conversationJoined', {
      conversationId,
      message: 'Joined conversation successfully.',
    });
  } catch (error) {
    logger.error('Error joining conversation:', error);
    socket.emit('conversationError', { message: 'Failed to join conversation.' });
  }
};

const getConversationHistory = async (socket, conversationId) => {
  try {
    const userId = socket.user.user_id;
    const conversation = await Conversation.findById(conversationId);

    if (!conversation || !conversation.participants.includes(userId)) {
      socket.emit('conversationError', {
        message: 'Conversation not found or user not a participant.',
      });
      return;
    }

    const messages = await Message.find({ conversation: conversationId })
      .populate('sender', 'name profile_img')
      .sort({ createdAt: 1 })
      .limit(50); // Limit to last 50 messages for history

    socket.emit('conversationHistory', { conversationId, messages });
  } catch (error) {
    logger.error('Error getting conversation history:', error);
    socket.emit('conversationError', { message: 'Failed to get conversation history.' });
  }
};

const getUserConversations = async (socket) => {
  try {
    const userId = socket.user.user_id;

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

    socket.emit('userConversations', conversations);
  } catch (error) {
    logger.error('Error getting user conversations:', error);
    socket.emit('conversationError', { message: 'Failed to get user conversations.' });
  }
};

const handleTyping = async (socket, data) => {
  try {
    const { conversationId, isTyping } = data;
    const userId = socket.user.user_id;
    const userName = socket.user.name; // Assuming user name is available on socket.user

    if (!conversationId) {
      logger.error('handleTyping: Missing conversationId.');
      return;
    }

    // Broadcast typing status to all other participants in the conversation room
    socket.to(conversationId.toString()).emit('typing', {
      conversationId,
      userId,
      userName,
      isTyping,
    });
  } catch (error) {
    logger.error('Error handling typing event:', error);
  }
};

const markMessagesAsRead = async (socket, conversationId) => {
  try {
    const userId = socket.user.user_id;

    await Message.updateMany(
      { conversation: conversationId, sender: { $ne: userId }, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } },
    );

    // Optionally, emit an event to update read status for other participants
    // This would involve fetching the updated messages and sending them back
    // For now, we'll rely on the frontend re-fetching or optimistic updates.
    // Or, a more targeted event could be emitted: io.to(conversationId).emit('messagesRead', { conversationId, userId });
  } catch (error) {
    logger.error('Error marking messages as read:', error);
  }
};

module.exports = {
  sendMessage,
  joinConversation,
  getConversationHistory,
  getUserConversations,
  handleTyping,
  markMessagesAsRead,
};
