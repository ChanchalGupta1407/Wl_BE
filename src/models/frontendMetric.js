const mongoose = require('mongoose');

const frontendMetricSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      enum: ['LCP', 'CLS', 'FCP', 'TTFB', 'INP'],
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
    pageLoadId: {
      type: String,
      default: null,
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
    deviceMemory: { type: Number, default: null },
    hardwareConcurrency: { type: Number, default: null },
    effectiveType: { type: String, default: null },
    downlink: { type: Number, default: null },
    rtt: { type: Number, default: null },
    screenWidth: { type: Number, default: null },
    screenHeight: { type: Number, default: null },
    targetElement: { type: String, default: null },
  },
  { timestamps: true },
);

// Compound index for admin aggregation queries (filter by date range + metric name)
frontendMetricSchema.index({ createdAt: 1, name: 1 });

// TTL index to automatically clear old metrics (e.g. keep for 30 days)
frontendMetricSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('FrontendMetric', frontendMetricSchema);
