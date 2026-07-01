/**
 * @swagger
 * components:
 *   schemas:
 *     ActiveSubscription:
 *       type: object
 *       required:
 *         - plan
 *         - subscriber
 *         - subscriberType
 *         - status
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the active subscription
 *           example: 60d0fe4f5311236168a109c0
 *         plan:
 *           type: string
 *           description: ID of the subscription plan
 *           example: 60d0fe4f5311236168a109c1
 *         subscriber:
 *           type: string
 *           description: ID of the subscriber (User, Entity, or Organisation)
 *           example: 60d0fe4f5311236168a109c2
 *         subscriberType:
 *           type: string
 *           enum: [User, Entity, Organisation]
 *           description: Type of the subscriber
 *           example: User
 *         status:
 *           type: string
 *           enum: [active, past_due, cancelled, pending_payment, failed_payment]
 *           description: Current status of the subscription
 *           example: active
 *         startDate:
 *           type: string
 *           format: date-time
 *           description: Start date of the current billing cycle
 *           example: 2025-12-01T10:00:00.000Z
 *         endDate:
 *           type: string
 *           format: date-time
 *           description: End date of the current billing cycle
 *           example: 2026-12-01T10:00:00.000Z
 *         nextBillingDate:
 *           type: string
 *           format: date-time
 *           description: Next billing date for the subscription
 *           example: 2026-01-01T10:00:00.000Z
 *         paymentGatewaySubscriptionId:
 *           type: string
 *           description: ID from the payment gateway for managing recurring payments
 *           example: sub_abcdef123456
 *         lastPayment:
 *           type: object
 *           properties:
 *             paymentId: { type: string, example: "pay_ghijkl789012" }
 *             amount: { type: number, format: float, example: 99.99 }
 *             date: { type: string, format: "date-time", example: "2025-11-01T10:00:00.000Z" }
 *           description: Record of the last payment made
 *         trialEndDate:
 *           type: string
 *           format: date-time
 *           description: End date of the trial period (if applicable)
 *           example: 2025-12-15T10:00:00.000Z
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the active subscription was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the active subscription was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

/**
 * Tracks the active subscription for a specific subscriber.
 * This links a Plan to a User, Entity, or Organisation.
 */
const activeSubscriptionSchema = new mongoose.Schema(
  {
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plan',
      required: true,
    },
    // The entity that is subscribed
    subscriber: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      // This will refer to one of the models below based on subscriberType
      refPath: 'subscriberType',
    },
    subscriberType: {
      type: String,
      required: true,
      enum: ['User', 'Entity', 'Organisation'],
    },
    // Subscription status
    status: {
      type: String,
      required: true,
      enum: [
        'active',
        'past_due',
        'cancelled',
        'pending_payment',
        'failed_payment',
        'expired',
        'pending_cancellation',
        'upgraded',
      ],
      default: 'pending_payment',
      index: true,
    },
    // Dates for the current billing cycle
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
    },
    nextBillingDate: {
      type: Date,
    },
    billingType: {
      type: String,
      enum: ['recurring', 'one_time'],
      default: 'recurring',
    },
    // ID from the payment gateway (e.g., Razorpay) for managing recurring payments
    paymentGatewaySubscriptionId: {
      type: String,
      trim: true,
      index: true,
    },
    paymentGatewayOrderId: {
      type: String,
      trim: true,
    },
    // Record of the last payment made
    lastPayment: {
      paymentId: String,
      amount: Number,
      date: Date,
    },
    paymentDetails: {
      paymentId: String,
      subscriptionId: String,
      orderId: String,
      signature: String,
      amount: Number,
      currency: String,
      method: String,
      bank: String,
      card_id: String,
      created_at: Date,
    },
    // Array to store history of all successful payments for this subscription
    paymentHistory: [
      {
        paymentId: String,
        amount: Number,
        currency: String,
        method: String,
        status: String,
        date: Date,
      },
    ],
    // Trial period information, if applicable
    trialEndDate: {
      type: Date,
    },
    // Proration tracking for plan changes
    proratedCredit: {
      amount: { type: Number, default: 0 },
      fromPlan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan' },
      calculatedAt: { type: Date },
      remainingDays: { type: Number },
      applied: { type: Boolean, default: false },
    },
    previousPlan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Plan',
    },
    // Enforces single-city usage for certain subscriptions like day passes
    cityLock: {
      type: String,
      trim: true,
    },
    // Subscription usage tracking
    usedHours: {
      type: Number,
      default: 0,
    },
    // Recovery tracking
    recoveryAttempts: {
      type: Number,
      default: 0,
    },
    lastRecoveryAttempt: {
      type: Date,
    },
  },
  { timestamps: true },
);

activeSubscriptionSchema.index({ status: 1, billingType: 1, endDate: 1 });
// Compound index for the most common query pattern (subscriber lookup by status)
activeSubscriptionSchema.index({ subscriber: 1, subscriberType: 1, status: 1 });

// --- Static: findActiveForSubscriber ---
activeSubscriptionSchema.statics.findActiveForSubscriber = function (subscriberId, subscriberType) {
  return this.findOne({
    subscriber: subscriberId,
    subscriberType,
    status: 'active',
    endDate: { $gt: new Date() },
  })
    .populate('plan')
    .sort({ createdAt: -1 });
};

// --- Virtual: isExpired ---
activeSubscriptionSchema.virtual('isExpired').get(function () {
  return this.endDate ? this.endDate < new Date() : false;
});

const ActiveSubscription = mongoose.model('ActiveSubscription', activeSubscriptionSchema);
module.exports = ActiveSubscription;
