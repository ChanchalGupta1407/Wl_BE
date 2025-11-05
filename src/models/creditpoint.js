const mongoose = require('mongoose');

const creditPointSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: false,
    },
    points: {
      type: Number,
      required: true,
      default: 0,
    },
    redeemedPoints: {
      type: Number,
      default: 0,
    },
    amount: {
      type: Number,
      required: true,
      default: 0,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'REDEEMED', 'EXPIRED'],
      default: 'ACTIVE',
      index: true,
    },
    redemptions: [
      {
        bookingId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Booking',
          required: true,
        },
        points: {
          type: Number,
          required: true,
        },
        amount: {
          type: Number,
          required: true,
        },
        redeemedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    expiryDate: {
      type: Date,
      required: false,
      index: true,
      default: () => new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
    },
  },
  {
    timestamps: true,
  },
);

creditPointSchema.index({ userId: 1, status: 1 });

module.exports = mongoose.model('CreditPoint', creditPointSchema);
