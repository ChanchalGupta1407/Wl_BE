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
