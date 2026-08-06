const mongoose = require('mongoose');

/**
 * PlatformRevenueTransaction — A dedicated, clean ledger for all money the platform earns.
 *
 * This model is completely independent from entity wallet accounting (WalletTransaction).
 * Every commission deduction creates one record here for full auditability.
 *
 * Special case: isSubsidyPayment = true records platform paying the entity for
 * subscription-covered (₹0) bookings out of the platform's subscription revenue pool.
 */
const platformRevenueTransactionSchema = new mongoose.Schema(
  {
    // --- Source ---
    sourceType: {
      type: String,
      enum: ['Booking', 'FoodOrder', 'QRPayment'],
      required: true,
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: 'sourceType',
      required: true,
    },
    paymentTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentTransaction',
      required: false, // Not all sources have a PaymentTransaction (e.g., subscription-covered)
    },

    // --- Party ---
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
      index: true,
    },

    // --- Rule applied ---
    commissionRuleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommissionRule',
      default: null, // null means "no rule found, zero commission applied"
    },

    // --- Money (all in paise) ---
    grossAmount: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: '{VALUE} must be an integer (in paise).' },
    },
    baseAmount: {
      type: Number,
      required: true,
      min: 0,
      comment: 'The amount the rule was actually applied to (after discount/pgFee deductions)',
      validate: { validator: Number.isInteger, message: '{VALUE} must be an integer (in paise).' },
    },
    platformCommission: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: '{VALUE} must be an integer (in paise).' },
    },
    entityPayout: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: '{VALUE} must be an integer (in paise).' },
    },

    // --- Rule Snapshot (for audit, in case rule is later modified) ---
    calculationType: {
      type: String,
      enum: ['percentage', 'fixed', 'mixed', 'none'],
      default: 'none',
    },
    baseVariable: {
      type: String,
      enum: ['gross_total', 'net_paid', 'post_gateway', 'none'],
      default: 'none',
    },
    percentageApplied: { type: Number, default: 0 },
    fixedFeeApplied: { type: Number, default: 0 }, // in paise

    // --- Special Flags ---
    // True when platform is paying entity a subsidy for a subscription-covered (₹0) booking.
    // In this case platformCommission = 0 and entityPayout = subscriptionSubsidyRate (platform outflow).
    isSubsidyPayment: {
      type: Boolean,
      default: false,
    },
    // Reason when commission is skipped (e.g., partial cancellation, promo-free, no-rule)
    skipReason: {
      type: String,
      enum: [
        'partial_cancellation',
        'promo_free',
        'no_rule_found',
        'zero_amount',
        null,
      ],
      default: null,
    },

    // --- Settlement ---
    status: {
      type: String,
      enum: ['pending', 'settled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true },
);

// Indexes for the admin revenue ledger
platformRevenueTransactionSchema.index({ entityId: 1, createdAt: -1 });
platformRevenueTransactionSchema.index({ sourceType: 1, sourceId: 1 }, { unique: true });
platformRevenueTransactionSchema.index({ commissionRuleId: 1 });
platformRevenueTransactionSchema.index({ status: 1, createdAt: -1 });

const PlatformRevenueTransaction = mongoose.model(
  'PlatformRevenueTransaction',
  platformRevenueTransactionSchema,
);
module.exports = PlatformRevenueTransaction;
