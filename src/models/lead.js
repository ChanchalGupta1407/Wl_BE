const mongoose = require('mongoose');
const {
  LEAD_STATUSES,
  LEAD_SOURCES,
  LEAD_SOURCE_TYPES,
  LEAD_ACTIVITY_TYPES,
} = require('../constants/leadConstants');

/**
 * @description Dedicated Lead model — completely separate from the User collection.
 *
 * Key design decisions:
 *  - Uses a standard MongoDB ObjectId (_id). No `otp-` prefix hacks.
 *  - `sourceType` encodes where the lead came from (admin, otp flow, contact form) as a
 *    proper enum field rather than encoding it in the primary key.
 *  - `userId` is an optional forward-reference: once a lead converts and creates a User
 *    account, we store the link here. The User model stays clean.
 *  - Activities are embedded for now (low-volume). A future `LeadActivity` collection
 *    can be introduced once per-lead activity counts grow significantly.
 */
const leadActivitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: LEAD_ACTIVITY_TYPES,
      default: 'system',
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    actor: {
      type: String,
      trim: true,
      default: 'admin',
    },
    date: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true },
);

const leadSchema = new mongoose.Schema(
  {
    /* ─── Core identity ─────────────────────────────────────────── */
    name: {
      type: String,
      trim: true,
      default: null,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },

    /* ─── CRM fields ─────────────────────────────────────────────── */
    status: {
      type: String,
      enum: LEAD_STATUSES,
      default: 'New',
      index: true,
    },
    source: {
      type: String,
      enum: LEAD_SOURCES,
      default: 'Admin Created',
    },
    /**
     * sourceType is a machine-readable origin field.
     *  - 'admin_created'  : manually created by an admin
     *  - 'email_otp'      : user verified email but never finished signup
     *  - 'contact_us'     : submitted via the public Contact Us form
     *  - 'other'          : catch-all
     */
    sourceType: {
      type: String,
      enum: LEAD_SOURCE_TYPES,
      default: 'admin_created',
    },
    owner: {
      type: String,
      trim: true,
      default: null,
    },
    city: {
      type: String,
      trim: true,
      default: null,
    },
    tags: {
      type: [String],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
      default: null,
    },
    nextFollowUp: {
      type: Date,
      default: null,
    },
    lastActivity: {
      type: Date,
      default: null,
    },

    /* ─── Conversion link ────────────────────────────────────────── */
    /**
     * Set when this lead converts to a registered User.
     * Allows analytics / funnel tracking without polluting the User model.
     */
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },

    /* ─── Activity timeline ──────────────────────────────────────── */
    activities: {
      type: [leadActivitySchema],
      default: [],
    },

    /* ─── Soft delete ────────────────────────────────────────────── */
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true },
);

/* ── Compound index for fast admin dashboard queries ─────────────── */
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ createdAt: -1 });

/* ── Soft-delete middleware ──────────────────────────────────────── */
leadSchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
leadSchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

module.exports = mongoose.model('Lead', leadSchema);
