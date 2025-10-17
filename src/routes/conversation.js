const express = require('express');
const router = express.Router();
const {
  createConversation,
  getUserConversationsRest,
  getConversationById,
  addParticipants,
  markMessagesAsRead,
  removeParticipant,
  renameConversation,
  leaveConversation,
  getConversationMessages, // Import the new function
} = require('../controllers/conversationController');

// Create a new conversation
router.post('/', createConversation);

// Get all conversations for the authenticated user
router.get('/', getUserConversationsRest);

// Get a single conversation by ID
router.get('/:conversationId', getConversationById);

// Add participants to a conversation (for group chats)
router.put('/:conversationId/participants', addParticipants);
router.put('/:conversationId/participants/:participantId', removeParticipant);
router.put('/:conversationId/rename', renameConversation);
router.post('/:conversationId/leave', leaveConversation);

// Mark messages in a conversation as read
router.put('/:conversationId/read', markMessagesAsRead);

// Get messages for a specific conversation
router.get('/:conversationId/messages', getConversationMessages);

module.exports = router;
