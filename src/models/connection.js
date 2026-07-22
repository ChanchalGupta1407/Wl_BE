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
    message: {
      type: String,
      default: null,
      trim: true,
      maxlength: 500,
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
