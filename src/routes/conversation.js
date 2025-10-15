const express = require('express');
const router = express.Router();
const {
  createConversation,
  getUserConversationsRest,
  getConversationById,
  addParticipants,
  markMessagesAsRead
} = require('../controllers/conversationController');

// Create a new conversation
router.post('/', createConversation);

// Get all conversations for the authenticated user
router.get('/', getUserConversationsRest);

// Get a single conversation by ID
router.get('/:conversationId', getConversationById);

// Add participants to a conversation (for group chats)
router.put('/:conversationId/participants', addParticipants);

// Mark messages in a conversation as read
router.put('/:conversationId/read', markMessagesAsRead);

module.exports = router;
