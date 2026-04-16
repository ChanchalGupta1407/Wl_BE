/**
 * @swagger
 * components:
 *   schemas:
 *     Reply:
 *       type: object
 *       required:
 *         - feedbackId
 *         - replyText
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the reply
 *           example: 60d0fe4f5311236168a109c0
 *         feedbackId:
 *           type: string
 *           description: ID of the feedback this reply belongs to
 *           example: 60d0fe4f5311236168a109c1
 *         replyText:
 *           type: string
 *           description: The content of the reply
 *           example: Thank you for your feedback!
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the reply was created
 *           example: 2025-12-01T10:00:00.000Z
 */
const mongoose = require('mongoose');
const replySchema = new mongoose.Schema({
  feedbackId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Feedback',
    required: true,
  },
  replyText: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

replySchema.index({ feedbackId: 1, createdAt: -1 });

const Reply = mongoose.model('Reply', replySchema);
module.exports = Reply;
