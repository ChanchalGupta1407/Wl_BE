const mongoose = require('mongoose');

const frontendMetricSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      enum: ['LCP', 'FID', 'CLS', 'FCP', 'TTFB', 'INP'],
      index: true,
    },
    value: {
      type: Number,
      required: true,
    },
    rating: {
      type: String,
      enum: ['good', 'needs-improvement', 'poor'],
      required: true,
    },
    path: {
      type: String,
      required: true,
      index: true,
    },
    userAgent: {
      type: String,
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true },
);

// TTL index to automatically clear old metrics (e.g. keep for 30 days)
frontendMetricSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('FrontendMetric', frontendMetricSchema);
