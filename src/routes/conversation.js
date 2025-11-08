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

/**
 * @swagger
 * tags:
 *   name: Conversation
 *   description: API for managing real-time conversations and messages
 */

/**
 * @swagger
 * /conversations:
 *   post:
 *     summary: Create a new conversation
 *     tags: [Conversation]
 *     description: Creates a new individual or group conversation.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - participants
 *             properties:
 *               participants:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array of User IDs to include in the conversation.
 *                 example: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *               type:
 *                 type: string
 *                 enum: [individual, group]
 *                 description: Type of conversation (individual or group). Defaults to 'individual'.
 *                 example: group
 *               name:
 *                 type: string
 *                 description: Name of the group conversation (required for group type).
 *                 example: Project Alpha Team
 *     responses:
 *       201:
 *         description: Conversation created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Conversation'
 *             examples:
 *               individualConversation:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *                   type: "individual"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *               groupConversation:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c3"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c4"]
 *                   type: "group"
 *                   name: "Project Alpha Team"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingParticipants:
 *                 value:
 *                   success: false
 *                   message: "Participants array cannot be empty"
 *               MissingGroupName:
 *                 value:
 *                   success: false
 *                   message: "Group name is required for group conversations"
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
 *           fetch('/api/conversations', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"],
 *               type: "individual"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/conversations" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"participants": ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"], "type": "individual"}'
 * *   get:
 *     summary: Get user conversations
 *     tags: [Conversation]
 *     description: Retrieves a list of all conversations the authenticated user is a part of.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of conversations.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Conversation'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *                     type: "individual"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c4"]
 *                     type: "group"
 *                     name: "Project Alpha Team"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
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
 *           fetch('/api/conversations', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/conversations" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router
  .route('/')
  .post(createConversation)
  .get(getUserConversationsRest);

/**
 * @swagger
 * /conversations/{conversationId}:
 *   get:
 *     summary: Get a single conversation by ID
 *     tags: [Conversation]
 *     description: Retrieves details of a specific conversation by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the conversation to retrieve.
 *     responses:
 *       200:
 *         description: Conversation details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Conversation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *                   type: "individual"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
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
 *         description: Forbidden - User not a participant in the conversation.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not a participant in the conversation
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/:conversationId', getConversationById);

/**
 * @swagger
 * /conversations/{conversationId}/participants:
 *   put:
 *     summary: Add participants to a group conversation
 *     tags: [Conversation]
 *     description: Adds one or more participants to an existing group conversation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the group conversation.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - newParticipants
 *             properties:
 *               newParticipants:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array of User IDs to add to the conversation.
 *                 example: ["60d0fe4f5311236168a109c3"]
 *     responses:
 *       200:
 *         description: Participants added successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Conversation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2", "60d0fe4f5311236168a109c3"]
 *                   type: "group"
 *                   name: "Project Alpha Team"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Conversation is not a group chat or participants already exist.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotGroupChat:
 *                 value:
 *                   success: false
 *                   message: Conversation is not a group chat
 *               ParticipantsExist:
 *                 value:
 *                   success: false
 *                   message: One or more participants already exist in the conversation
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
 *         description: Forbidden - User not authorized to add participants.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not authorized to add participants
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0/participants', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               newParticipants: ["60d0fe4f5311236168a109c3"]
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0/participants" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"newParticipants": ["60d0fe4f5311236168a109c3"]}'
 * */
router.put('/:conversationId/participants', addParticipants);

/**
 * @swagger
 * /conversations/{conversationId}/participants/{participantId}:
 *   put:
 *     summary: Remove a participant from a group conversation
 *     tags: [Conversation]
 *     description: Removes a specific participant from a group conversation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the group conversation.
 *       - in: path
 *         name: participantId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the participant to remove.
 *     responses:
 *       200:
 *         description: Participant removed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Conversation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *                   type: "group"
 *                   name: "Project Alpha Team"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Conversation is not a group chat or participant not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotGroupChat:
 *                 value:
 *                   success: false
 *                   message: Conversation is not a group chat
 *               ParticipantNotFound:
 *                 value:
 *                   success: false
 *                   message: Participant not found in conversation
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
 *         description: Forbidden - User not authorized to remove participants.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not authorized to remove participants
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0/participants/60d0fe4f5311236168a109c3', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0/participants/60d0fe4f5311236168a109c3" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.put('/:conversationId/participants/:participantId', removeParticipant);

/**
 * @swagger
 * /conversations/{conversationId}/rename:
 *   put:
 *     summary: Rename a group conversation
 *     tags: [Conversation]
 *     description: Renames an existing group conversation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the group conversation to rename.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *                 description: The new name for the group conversation.
 *                 example: New Project Name
 *     responses:
 *       200:
 *         description: Conversation renamed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Conversation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   participants: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *                   type: "group"
 *                   name: "New Project Name"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Conversation is not a group chat or invalid name.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotGroupChat:
 *                 value:
 *                   success: false
 *                   message: Conversation is not a group chat
 *               InvalidName:
 *                 value:
 *                   success: false
 *                   message: Invalid conversation name provided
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
 *         description: Forbidden - User not authorized to rename conversation.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not authorized to rename conversation
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0/rename', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "New Project Name"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0/rename" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "New Project Name"}'
 * */
router.put('/:conversationId/rename', renameConversation);

/**
 * @swagger
 * /conversations/{conversationId}/leave:
 *   post:
 *     summary: Leave a group conversation
 *     tags: [Conversation]
 *     description: Allows a user to leave a group conversation.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the group conversation to leave.
 *     responses:
 *       200:
 *         description: Successfully left the conversation.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Successfully left conversation" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Successfully left conversation"
 *       400:
 *         description: Bad Request - Conversation is not a group chat or user is not a participant.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotGroupChat:
 *                 value:
 *                   success: false
 *                   message: Conversation is not a group chat
 *               NotParticipant:
 *                 value:
 *                   success: false
 *                   message: User is not a participant in this conversation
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
 *         description: Forbidden - User not authorized to leave conversation.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not authorized to leave conversation
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0/leave', {
 *             method: 'POST',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0/leave" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.post('/:conversationId/leave', leaveConversation);

/**
 * @swagger
 * /conversations/{conversationId}/read:
 *   put:
 *     summary: Mark messages in a conversation as read
 *     tags: [Conversation]
 *     description: Marks all unread messages in a specific conversation as read for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the conversation.
 *     responses:
 *       200:
 *         description: Messages marked as read successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Messages marked as read" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Messages marked as read"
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
 *         description: Forbidden - User not a participant in the conversation.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not a participant in the conversation
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c0/read', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c0/read" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.put('/:conversationId/read', markMessagesAsRead);

/**
 * @swagger
 * /conversations/{conversationId}/messages:
 *   get:
 *     summary: Get messages for a specific conversation
 *     tags: [Conversation]
 *     description: Retrieves a list of messages for a given conversation, with optional pagination.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the conversation.
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 50
 *         description: Maximum number of messages to return.
 *       - in: query
 *         name: skip
 *         schema:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *         description: Number of messages to skip for pagination.
 *     responses:
 *       200:
 *         description: A list of messages.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Message'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     conversationId: "60d0fe4f5311236168a109c1"
 *                     sender: "60d0fe4f5311236168a109c2"
 *                     content: "Hello there!"
 *                     readBy: ["60d0fe4f5311236168a109c2"]
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     conversationId: "60d0fe4f5311236168a109c1"
 *                     sender: "60d0fe4f5311236168a109c4"
 *                     content: "Hi! How are you?"
 *                     readBy: ["60d0fe4f5311236168a109c2", "60d0fe4f5311236168a109c4"]
 *                     createdAt: "2025-11-01T10:01:00.000Z"
 *                     updatedAt: "2025-11-01T10:01:00.000Z"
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
 *         description: Forbidden - User not a participant in the conversation.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - User not a participant in the conversation
 *       404:
 *         description: Conversation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Conversation not found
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
 *           fetch('/api/conversations/60d0fe4f5311236168a109c1/messages?limit=10&skip=0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/conversations/60d0fe4f5311236168a109c1/messages?limit=10&skip=0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/:conversationId/messages', getConversationMessages);

module.exports = router;
