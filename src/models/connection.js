/**
 * @swagger
 * components:
 *   schemas:
 *     Connection:
 *       type: object
 *       required:
 *         - fromUser
 *         - toUser
 *       properties:
 *         _id:
 *           type: string
 *           description: Auto-generated ID
 *           example: 60d0fe4f5311236168a109c0
 *         fromUser:
 *           type: string
 *           description: ID of the user who sent the connection interest
 *           example: 60d0fe4f5311236168a109c1
 *         toUser:
 *           type: string
 *           description: ID of the user receiving the connection interest
 *           example: 60d0fe4f5311236168a109c2
 *         venueId:
 *           type: string
 *           description: ID of the venue where they discovered each other
 *           example: 60d0fe4f5311236168a109c3
 *         status:
 *           type: string
 *           enum: [pending, accepted, ignored, blocked]
 *           description: Current status of the connection request
 *           example: pending
 *         conversationId:
 *           type: string
 *           description: ID of auto-created Conversation on accept
 *           example: 60d0fe4f5311236168a109c4
 *         respondedAt:
 *           type: string
 *           format: date-time
 *           description: When the recipient responded to the request
 *           example: "2026-03-20T12:00:00.000Z"
 *         reportReason:
 *           type: string
 *           description: Reason if the user was reported for abuse
 *           example: "Spam messages"
 */
const mongoose = require('mongoose');

const connectionSchema = new mongoose.Schema(
  {
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    toUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'ignored', 'blocked'],
      default: 'pending',
      index: true,
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      default: null,
    },
    respondedAt: {
      type: Date,
      default: null,
    },
    reportReason: {
      type: String,
      default: null,
    },
  },
  { timestamps: true },
);

// Prevent duplicate connection requests between the same two users
connectionSchema.index({ fromUser: 1, toUser: 1 }, { unique: true });

// Efficient queries: "received requests" and "my connections"
connectionSchema.index({ toUser: 1, status: 1 });

// Rate limiting: count requests sent today by a user
connectionSchema.index({ fromUser: 1, createdAt: 1 });

const Connection = mongoose.model('Connection', connectionSchema);
module.exports = Connection;
