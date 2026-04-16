const mongoose = require('mongoose');

/**
 * EmailSuppression stores email addresses that should NOT receive emails.
 * Populated by SES bounce/complaint SNS notifications.
 *
 * AWS SES thresholds:
 *   - Bounce rate  > 5%  → account paused
 *   - Complaint rate > 0.1% → account paused
 */
const emailSuppressionSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    reason: {
      type: String,
      enum: ['bounce', 'complaint', 'manual', 'unsubscribe'],
      required: true,
    },
    // SES bounce sub-type: Permanent, Transient, Undetermined
    bounceType: {
      type: String,
      trim: true,
      default: null,
    },
    // SES bounce sub-type detail: General, NoEmail, Suppressed, etc.
    bounceSubType: {
      type: String,
      trim: true,
      default: null,
    },
    // SES complaint feedback type: abuse, auth-failure, fraud, etc.
    complaintFeedbackType: {
      type: String,
      trim: true,
      default: null,
    },
    // Raw SNS message ID for audit trail
    snsMessageId: {
      type: String,
      trim: true,
      default: null,
    },
    // The full raw notification for debugging
    rawNotification: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    source: {
      type: String,
      trim: true,
      default: null,
    },
    suppressedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

/**
 * Check if an email is suppressed.
 * @param {string} email
 * @returns {Promise<boolean>}
 */
emailSuppressionSchema.statics.isSuppressed = async function (email) {
  if (!email) return false;
  const exists = await this.exists({ email: String(email).toLowerCase().trim() });
  return Boolean(exists);
};

/**
 * Suppress an email address.
 * Uses upsert to avoid duplicate key errors on race conditions.
 * @param {string} email
 * @param {string} reason - 'bounce' | 'complaint' | 'manual' | 'unsubscribe'
 * @param {object} [metadata={}]
 */
emailSuppressionSchema.statics.suppressEmail = async function (email, reason, metadata = {}) {
  const normalizedEmail = String(email).toLowerCase().trim();
  return this.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        reason,
        suppressedAt: new Date(),
        ...metadata,
      },
    },
    { upsert: true, new: true },
  );
};

const EmailSuppression = mongoose.model('EmailSuppression', emailSuppressionSchema);
module.exports = EmailSuppression;
