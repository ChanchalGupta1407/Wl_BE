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
    minPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    maxPrice: {
      type: Number,
      required: true,
      validate: {
        validator: function (v) {
          return v >= this.minPrice;
        },
        message: (props) =>
          `Max price (${props.value}) must be greater than or equal to min price (${this.minPrice})`,
      },
    },
    // Billing cycle for this plan
    period: {
      type: String,
      enum: ['day', 'week', 'month', 'year'],
      default: 'month',
    },
    // User-friendly description of the plan
    description: {
      type: String,
      trim: true,
    },
    // List of feature keys associated with this plan for programmatic access control
    features: {
      type: [String],
      required: true,
    },
    // For UI purposes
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
  },
  { timestamps: true },
);

const Plan = mongoose.model('Plan', planSchema);
module.exports = Plan;
