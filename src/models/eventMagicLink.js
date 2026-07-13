const mongoose = require('mongoose');

const eventMagicLinkSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },
    name: {
      type: String,
      trim: true,
      default: null,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ['pending', 'used', 'expired'],
      default: 'pending',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

eventMagicLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // Auto delete when expiresAt is reached

module.exports = mongoose.model('EventMagicLink', eventMagicLinkSchema);
