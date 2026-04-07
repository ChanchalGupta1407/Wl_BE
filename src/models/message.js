/**
 * @swagger
 * components:
 *   schemas:
 *     Message:
 *       type: object
 *       required:
 *         - conversation
 *         - sender
 *         - content
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the message
 *           example: 60d0fe4f5311236168a109c0
 *         conversation:
 *           type: string
 *           description: ID of the conversation this message belongs to
 *           example: 60d0fe4f5311236168a109c1
 *         sender:
 *           type: string
 *           description: ID of the user who sent the message
 *           example: 60d0fe4f5311236168a109c2
 *         content:
 *           type: string
 *           description: The actual content of the message
 *           example: Hello, how are you?
 *         readBy:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of User IDs who have read this message
 *           example: ["60d0fe4f5311236168a109c2"]
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the message was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the message was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  { timestamps: true },
);

messageSchema.index({ conversation: 1, createdAt: -1 });

const Message = mongoose.model('Message', messageSchema);
module.exports = Message;
