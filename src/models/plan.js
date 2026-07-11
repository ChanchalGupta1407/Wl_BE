const mongoose = require('mongoose');

/**
 * Defines the available subscription plans that can be purchased.
 * This model acts as a template for subscriptions.
 */

const planSchema = new mongoose.Schema(
  {
    planId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      // Example: 'pro_individual_monthly', 'basic_venue_yearly'
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    userType: {
      type: String,
      required: true,
      enum: ['individual', 'entity', 'corporate'],
      index: true,
    },
    planPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    period: {
      type: String,
      enum: ['day', 'week', 'month', 'year'],
      default: 'month',
    },
    description: {
      type: String,
      trim: true,
    },
    features: {
      type: [String],
      required: true,
    },
    isRecommended: {
      type: Boolean,
      default: false,
    },
    displayColor: {
      type: String,
      default: '#FFFFFF',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    isCustomPricing: {
      type: Boolean,
      default: false,
    },
    billingType: {
      type: String,
      enum: ['recurring', 'one_time'],
      default: 'recurring',
    },
    razorpay_plan_id: {
      type: String,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    config: {
      isMultiCity: { type: Boolean, default: false },
      canAccessPremiumVenues: { type: Boolean, default: false },
      waiveMandatoryFood: { type: Boolean, default: false },
    },
    tier: {
      type: Number,
      default: 1, // 1: Day, 2: Week, 3: Month/Year
    },
  },
  { timestamps: true },
);

// Auto-derive tier from period when not explicitly set or on creation
const PERIOD_TIER_MAP = { day: 1, week: 2, month: 3, year: 3 };
planSchema.pre('validate', function (next) {
  // Only auto-set when tier is still the default (1) or missing
  if (this.isNew || this.isModified('period')) {
    const derivedTier = PERIOD_TIER_MAP[this.period] || 1;
    if (!this.isModified('tier')) {
      this.tier = derivedTier;
    }
  }
  next();
});

// --- Soft-delete query middleware ---
planSchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
planSchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

const Plan = mongoose.model('Plan', planSchema);
module.exports = Plan;
