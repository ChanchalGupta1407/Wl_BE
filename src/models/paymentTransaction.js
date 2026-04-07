/**
 * @swagger
 * components:
 *   schemas:
 *     PaymentTransaction:
 *       type: object
 *       required:
 *         - orderId
 *         - amount
 *         - user
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the payment transaction
 *           example: 60d0fe4f5311236168a109c0
 *         bookingId:
 *           type: string
 *           description: ID of the associated booking (if any)
 *           example: 60d0fe4f5311236168a109c1
 *         orderId:
 *           type: string
 *           description: Unique order ID from the payment gateway
 *           example: order_abcdef123456
 *         paymentId:
 *           type: string
 *           description: Unique payment ID from the payment gateway
 *           example: pay_ghijkl789012
 *         amount:
 *           type: number
 *           format: float
 *           description: Original amount of the transaction
 *           example: 1500.00
 *         pointsRedeemed:
 *           type: number
 *           description: Number of credit points redeemed in this transaction
 *           example: 100
 *         redeemPointsValueInINR:
 *           type: number
 *           format: float
 *           description: Monetary value of redeemed points in INR
 *           example: 100.00
 *         finalAmount:
 *           type: number
 *           format: float
 *           description: Final amount after applying discounts/redemptions
 *           example: 1400.00
 *         pointsEarned:
 *           type: number
 *           description: Number of credit points earned from this transaction
 *           example: 14
 *         actualPointsRedeemed:
 *           type: number
 *           description: Actual number of points redeemed
 *           example: 100
 *         currency:
 *           type: string
 *           description: Currency of the transaction
 *           example: INR
 *         status:
 *           type: string
 *           enum: [pending, completed, failed, refunded]
 *           description: Status of the payment transaction
 *           example: completed
 *         timestamp:
 *           type: string
 *           format: date-time
 *           description: Timestamp of the transaction
 *           example: 2025-12-01T10:00:00.000Z
 *         workspace:
 *           type: string
 *           description: Name or ID of the workspace
 *           example: Main Hall
 *         bookingType:
 *           type: string
 *           description: Type of booking
 *           example: Day
 *         durationType:
 *           type: string
 *           description: Duration type of the booking
 *           example: hourly
 *         user:
 *           type: string
 *           description: ID of the user who made the transaction
 *           example: 60d0fe4f5311236168a109c2
 *         razorpaySignature:
 *           type: string
 *           description: Razorpay signature for verification
 *           example: some_razorpay_signature_string
 *         refundId:
 *           type: string
 *           description: ID of the refund transaction (if applicable)
 *           example: refund_xyzabc123456
 *         refundAmount:
 *           type: number
 *           format: float
 *           description: Amount refunded (if applicable)
 *           example: 100.00
 *         rawRazorpayDetails:
 *           type: object
 *           properties:
 *             razorpay_order_id: { type: string, example: "order_abcdef123456" }
 *             razorpay_payment_id: { type: string, example: "pay_ghijkl789012" }
 *             razorpay_signature: { type: string, example: "some_razorpay_signature_string" }
 *           description: Raw details from Razorpay webhook
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the transaction record was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the transaction record was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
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
      enum: ['subscription', 'event_registration', 'wallet_topup', 'other'],
      default: 'subscription',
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
    rawRazorpayDetails: {
      razorpay_order_id: { type: String },
      razorpay_payment_id: { type: String },
      razorpay_signature: { type: String },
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
