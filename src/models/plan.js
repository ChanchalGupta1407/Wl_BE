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
    razorpay_plan_id: {
      type: String,
    },
    // ✅ Soft delete flag
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true },
);

const Plan = mongoose.model('Plan', planSchema);
module.exports = Plan;
