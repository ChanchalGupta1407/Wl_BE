/**
 * @swagger
 * components:
 *   schemas:
 *     Plan:
 *       type: object
 *       required:
 *         - planId
 *         - name
 *         - userType
 *         - planPrice
 *         - features
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the plan
 *           example: 60d0fe4f5311236168a109c0
 *         planId:
 *           type: string
 *           description: Unique identifier for the plan (e.g., 'pro_individual_monthly')
 *           example: pro_individual_monthly
 *         name:
 *           type: string
 *           description: Display name of the plan
 *           example: Pro Individual Monthly
 *         userType:
 *           type: string
 *           enum: [individual, entity, corporate]
 *           description: Type of user this plan is for
 *           example: individual
 *         planPrice:
 *           type: number
 *           format: float
 *           description: Price of the plan
 *           example: 99.99
 *         period:
 *           type: string
 *           enum: [day, week, month, year]
 *           description: Billing period of the plan
 *           example: month
 *         description:
 *           type: string
 *           description: Detailed description of the plan
 *           example: Access to all pro features for individuals on a monthly basis.
 *         features:
 *           type: array
 *           items:
 *             type: string
 *           description: List of features included in the plan
 *           example: ["Unlimited bookings", "Priority support", "Advanced analytics"]
 *         isRecommended:
 *           type: boolean
 *           description: Indicates if this plan is recommended
 *           example: true
 *         displayColor:
 *           type: string
 *           description: Hex color code for displaying the plan
 *           example: "#FFD700"
 *         isActive:
 *           type: boolean
 *           description: Indicates if the plan is active and available
 *           example: true
 *         isCustomPricing:
 *           type: boolean
 *           description: Indicates if the plan has custom pricing
 *           example: false
 *         razorpay_plan_id:
 *           type: string
 *           description: Razorpay plan ID if integrated with Razorpay
 *           example: plan_abcdef123456
 *         isDeleted:
 *           type: boolean
 *           description: Flag for soft deletion
 *           example: false
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the plan was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the plan was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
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
