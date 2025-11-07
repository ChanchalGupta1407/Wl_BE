/**
 * @swagger
 * components:
 *   schemas:
 *     Conversation:
 *       type: object
 *       required:
 *         - participants
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the conversation
 *           example: 60d0fe4f5311236168a109c0
 *         participants:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of User IDs participating in the conversation
 *           example: ["60d0fe4f5311236168a109c1", "60d0fe4f5311236168a109c2"]
 *         type:
 *           type: string
 *           enum: [individual, group]
 *           description: Type of conversation (individual or group)
 *           example: individual
 *         lastMessage:
 *           type: string
 *           description: ID of the last message in the conversation
 *           example: 60d0fe4f5311236168a109c3
 *         name:
 *           type: string
 *           description: Name of the conversation (for group chats)
 *           example: Team Discussion
 *         admin:
 *           type: string
 *           description: ID of the User who is the admin of the group chat
 *           example: 60d0fe4f5311236168a109c1
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the conversation was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the conversation was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
    ],
    type: {
      type: String,
      enum: ['individual', 'group'],
      default: 'individual',
    },
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message',
    },
    // For group chats, you might add a name and admin
    name: {
      type: String,
      trim: true,
    },
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true },
);

const Conversation = mongoose.model('Conversation', conversationSchema);
module.exports = Conversation;
