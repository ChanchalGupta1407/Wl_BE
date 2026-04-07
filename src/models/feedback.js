/**
 * @swagger
 * components:
 *   schemas:
 *     Feedback:
 *       type: object
 *       required:
 *         - userId
 *         - bookingId
 *         - entityId
 *         - feedbackText
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the feedback
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user who submitted the feedback
 *           example: 60d0fe4f5311236168a109c1
 *         bookingId:
 *           type: string
 *           description: ID of the booking associated with this feedback
 *           example: 60d0fe4f5311236168a109c2
 *         entityId:
 *           type: string
 *           description: ID of the entity (restaurant/venue) this feedback is for
 *           example: 60d0fe4f5311236168a109c3
 *         feedbackText:
 *           type: string
 *           description: The detailed feedback message
 *           example: The service was excellent and the food was delicious.
 *         ratings:
 *           type: object
 *           properties:
 *             workspaceExperience:
 *               type: number
 *               minimum: 1
 *               maximum: 5
 *               description: Rating for workspace experience (1-5)
 *               example: 5
 *             foodExperience:
 *               type: number
 *               minimum: 1
 *               maximum: 5
 *               description: Rating for food experience (1-5)
 *               example: 4
 *             overallExperience:
 *               type: number
 *               minimum: 1
 *               maximum: 5
 *               description: Overall experience rating (1-5)
 *               example: 5
 *         replies:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Reply IDs to this feedback
 *           example: ["60d0fe4f5311236168a109c4"]
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the feedback was submitted
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the feedback was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
      index: true,
    },
    feedbackText: {
      type: String,
      required: false,
      trim: true,
    },
    ratings: {
      workspaceExperience: {
        type: Number,
        required: false,
        min: 1,
        max: 5,
      },
      foodExperience: {
        type: Number,
        required: false,
        min: 1,
        max: 5,
      },
      overallExperience: {
        type: Number,
        required: false,
        min: 1,
        max: 5,
      },
    },
    replies: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Reply',
      },
    ],
    // NOTE: Manual `createdAt` removed (audit fix). Mongoose `timestamps: true` handles it.
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Index for user's feedback history queries
feedbackSchema.index({ userId: 1 });

const Feedback = mongoose.model('Feedback', feedbackSchema);
module.exports = Feedback;
