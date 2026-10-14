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
      // Required for recurring plans; optional for one_time and entity row-based plans
      required: function () {
        if (this.billingType === 'one_time') return false;
        if (this.userType === 'entity' && Array.isArray(this.pricingOptions) && this.pricingOptions.length > 0) {
          return false;
        }
        return true;
      },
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
    pricingOptions: [
      {
        duration: { type: String, trim: true }, // custom duration strings allowed
        label: { type: String, trim: true },
        price: { type: Number, min: 0 },
        expiryDate: { type: Date }, // Exact calendar date for expiry
        description: { type: String, trim: true },
        features: [{ type: String }], // Separate features per pricing option
        /** Entity: mark this custom pricing row as the Free Trial option (price should be 0). */
        isFreeTrial: { type: Boolean, default: false },
        trialOffer: {
          name: { type: String, trim: true },
          durationDays: { type: Number, min: 0 },
          includedHours: { type: Number, min: 0 },
        },
        /** Razorpay subscription plan for this row when plan billingType is recurring */
        razorpay_plan_id: { type: String, trim: true },
        razorpay_interval: { type: Number, min: 1 },
        razorpay_period: { type: String, trim: true },
      },
    ],
    hasFreeTrial: {
      type: Boolean,
      default: false,
    },
    freeTrialUntil: {
      type: Date,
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
      isMultiCity: { type: Boolean },
      canAccessPremiumVenues: { type: Boolean },
      canAccessVipVenues: { type: Boolean },
      waiveMandatoryFood: { type: Boolean },
      /** Credits awarded when subscription activates. 0 = none; omit to use period default. */
      includedCredits: { type: Number, min: 0, default: undefined },
      /** Max subscription-covered booking hours per cycle. 0 = no hour quota. */
      maxHours: { type: Number, min: 0, default: undefined },
      /** Guests covered at subscription rates (extras pay standard). */
      maxCoveredGuests: { type: Number, min: 0, default: undefined },
      /** Premium+ networking hub access */
      canAccessNetworking: { type: Boolean },
      /** Use wallet credits when paying for F&B orders */
      canUseCreditsForFnB: { type: Boolean },
      /** Full venue menu browsing / ordering access */
      canAccessMenu: { type: Boolean },
      /** WorkLeisure events access */
      canAccessEvents: { type: Boolean },
      /** Show live available-hour visibility in workspace UI */
      canSeeAvailableHours: { type: Boolean },
      /** VIP personalized menu recommendations */
      personalizedMenuRecommendations: { type: Boolean },
    },
    tier: {
      type: Number,
      default: 1, // Day pass: 1=Economical, 2=Premium, 3=VIP. Week/month/year may auto-derive.
    },
  },
  { timestamps: true },
);

// Auto-derive tier from period for week/month/year plans.
// Day passes use explicit tier (1=Economical, 2=Premium, 3=VIP) — do not override.
const PERIOD_TIER_MAP = { week: 2, month: 3, year: 3 };
planSchema.pre('validate', function (next) {
  if (this.isNew || this.isModified('period')) {
    if (this.period === 'day') return next();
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
