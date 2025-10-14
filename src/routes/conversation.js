const express = require('express');
const router = express.Router();
const conversationController = require('../controllers/conversationController');
const { auth } = require('../middlewares/auth');

// Middleware to protect all conversation routes
router.use(auth);

// Create a new conversation
router.post('/', conversationController.createConversation);

// Get all conversations for the authenticated user
router.get('/', conversationController.getUserConversationsRest);

// Get a single conversation by ID
router.get('/:conversationId', conversationController.getConversationById);

// Add participants to a conversation (for group chats)
router.put('/:conversationId/participants', conversationController.addParticipants);

// Mark messages in a conversation as read
router.put('/:conversationId/read', conversationController.markMessagesAsRead);

module.exports = router;
