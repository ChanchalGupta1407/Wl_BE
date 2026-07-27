const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    htmlContent: {
      type: String,
      required: true,
    },
    textContent: {
      type: String,
    },
    // Audience filter logic
    audienceFilter: {
      role: {
        type: String,
        enum: ['all', 'professional', 'entity', 'referral_partner'],
        default: 'all',
      },
      city: { type: String, default: null },
      isVerified: { type: Boolean, default: null },
      lastActivityDays: { type: Number, default: null },
      tags: { type: [String], default: [] },
      manualIncludes: { type: [String], default: [] },
      manualExcludes: { type: [String], default: [] },
    },
    status: {
      type: String,
      enum: ['Draft', 'Scheduled', 'Sending', 'Sent', 'Failed'],
      default: 'Draft',
    },
    scheduledAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    fromName: {
      type: String,
      default: 'Workleisure',
    },
    fromEmail: {
      type: String,
      default: null, // Fallback to process.env.SES_SENDER_EMAIL
    },
    replyTo: {
      type: String,
      default: null,
    },
    recipientsCount: {
      type: Number,
      default: 0,
    },
    metrics: {
      totalSent: { type: Number, default: 0 },
      totalFailed: { type: Number, default: 0 },
      opens: { type: Number, default: 0 },
      clicks: { type: Number, default: 0 },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

// Soft delete middleware
campaignSchema.pre(/^find/, function (next) {
  this.where({ isDeleted: { $ne: true } });
  next();
});

const Campaign = mongoose.model('Campaign', campaignSchema);

module.exports = Campaign;
