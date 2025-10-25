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
      enum: ['pending', 'completed', 'failed', 'refunded'],
      default: 'pending',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    workspace: String,
    bookingType: String,
    durationType: String,
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    razorpaySignature: String,
    refundId: String,
    refundAmount: Number,
    rawRazorpayDetails: {
      razorpay_order_id: { type: String },
      razorpay_payment_id: { type: String },
      razorpay_signature: { type: String },
    },
  },
  { timestamps: true },
);

const PaymentTransaction = mongoose.model('PaymentTransaction', paymentTransactionSchema);

module.exports = PaymentTransaction;
