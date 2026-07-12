const mongoose = require('mongoose');

const serviceLocationSchema = new mongoose.Schema(
  {
    country: {
      type: String,
      required: true,
      trim: true,
      default: 'India',
    },
    state: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      unique: true, // We likely only want one entry per city
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    onboardingCharge: {
      type: Number,
      default: 1000, // in INR
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

// Compound index for quick lookups
serviceLocationSchema.index({ country: 1, state: 1, city: 1 });

module.exports = mongoose.model('ServiceLocation', serviceLocationSchema);
