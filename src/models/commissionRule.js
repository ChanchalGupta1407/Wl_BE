const mongoose = require('mongoose');

/**
 * CommissionRule — The formula builder schema.
 *
 * Resolution Priority (highest wins):
 *   1. EntitySpecific rule for this exact entity
 *   2. Tier rule matching entity.venueTier
 *   3. Global rule
 *
 * If no rule is found, commission defaults to 0 (entity keeps all — safe default).
 */
const commissionRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    // --- Scope ---
    ruleType: {
      type: String,
      enum: ['Global', 'Tier', 'EntitySpecific'],
      required: true,
    },
    // Only required when ruleType === 'Tier'
    venueTier: {
      type: String,
      enum: ['standard', 'premium', 'vip'],
      default: null,
    },
    // Only required when ruleType === 'EntitySpecific'
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
    },

    // --- What system does this apply to? ---
    systemType: {
      type: String,
      enum: ['Booking', 'FoodOrder', 'QRPayment', 'All'],
      required: true,
    },

    // --- Formula ---
    calculationType: {
      type: String,
      enum: ['percentage', 'fixed', 'mixed'],
      required: true,
    },
    // Which amount the formula is applied to
    baseVariable: {
      type: String,
      enum: ['gross_total', 'net_paid', 'post_gateway'],
      required: true,
      default: 'gross_total',
    },
    // Used when calculationType is 'percentage' or 'mixed' (e.g., 10 = 10%)
    percentageValue: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    // Used when calculationType is 'fixed' or 'mixed' — stored in paise (e.g., 5000 = ₹50)
    fixedFee: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} must be an integer (in paise).',
      },
    },

    // --- Subscription Subsidy ---
    // When a booking is fully covered by a user's subscription (₹0 cash paid),
    // the platform pays the entity this flat amount out of pocket (in paise).
    // E.g., 15000 = ₹150 subsidy per covered booking.
    subscriptionSubsidyRate: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} must be an integer (in paise).',
      },
    },

    // --- Status ---
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },

    // --- Metadata ---
    notes: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true },
);

// Indexes for fast rule resolution
commissionRuleSchema.index({ ruleType: 1, isActive: 1 });
commissionRuleSchema.index({ entityId: 1, systemType: 1, isActive: 1 });
commissionRuleSchema.index({ venueTier: 1, systemType: 1, isActive: 1 });

// Validation: Tier rules must have a venueTier, EntitySpecific must have an entityId
commissionRuleSchema.pre('save', function (next) {
  if (this.ruleType === 'Tier' && !this.venueTier) {
    return next(new Error('venueTier is required for Tier rules.'));
  }
  if (this.ruleType === 'EntitySpecific' && !this.entityId) {
    return next(new Error('entityId is required for EntitySpecific rules.'));
  }
  if (this.calculationType === 'percentage' && !this.percentageValue) {
    return next(new Error('percentageValue is required for percentage rules.'));
  }
  if (this.calculationType === 'fixed' && !this.fixedFee) {
    return next(new Error('fixedFee is required for fixed rules.'));
  }
  if (this.calculationType === 'mixed' && !this.percentageValue && !this.fixedFee) {
    return next(new Error('At least one of percentageValue or fixedFee is required for mixed rules.'));
  }
  next();
});

const CommissionRule = mongoose.model('CommissionRule', commissionRuleSchema);
module.exports = CommissionRule;
