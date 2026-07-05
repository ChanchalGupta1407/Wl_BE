const mongoose = require('mongoose');

const paymentTransactionSchema = new mongoose.Schema(
  {
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: false,
    },
    orderId: {
      type: String,
      required: true,
    },
    paymentId: {
      type: String,
      required: false,
    },
    amount: {
      type: Number,
      required: true,
    },
    pointsRedeemed: {
      type: Number,
      default: 0,
    },
    redeemPointsValueInINR: {
      type: Number,
      default: 0,
    },
    finalAmount: {
      type: Number,
      default: 0,
    },
    pointsEarned: {
      type: Number,
      default: 0,
    },
    actualPointsRedeemed: {
      type: Number,
      default: 0,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'refunded', 'payment_captured_booking_failed'],
      default: 'pending',
    },
    type: {
      type: String,
      enum: ['subscription', 'event_registration', 'wallet_topup', 'booking', 'other'],
      default: 'booking',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    workspace: String,
    bookingType: String,
    durationType: String,
    metadata: {
      eventId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Event',
      },
      bookedSeats: {
        type: Number,
      },
      seatPrice: {
        type: Number,
      },
      subtotal: {
        type: Number,
      },
      couponCode: {
        type: String,
      },
      couponDiscount: {
        type: Number,
      },
      groupOfferPeople: {
        type: Number,
      },
      paymentMethod: {
        type: String,
      },
    },
    // Store original booking request data for recovery cron
    bookingData: {
      type: mongoose.Schema.Types.Mixed,
    },
    // Recovery tracking
    recoveryAttempts: {
      type: Number,
      default: 0,
    },
    lastRecoveryAttempt: {
      type: Date,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    razorpaySignature: String,
    refundId: String,
    refundAmount: Number,
    completedAt: {
      type: Date,
    },
    rawRazorpayDetails: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true },
);

// Indexes for common payment query patterns
paymentTransactionSchema.index({ user: 1, status: 1 });
paymentTransactionSchema.index({ orderId: 1 });
paymentTransactionSchema.index({ status: 1, recoveryAttempts: 1 });

const PaymentTransaction = mongoose.model('PaymentTransaction', paymentTransactionSchema);

module.exports = PaymentTransaction;
