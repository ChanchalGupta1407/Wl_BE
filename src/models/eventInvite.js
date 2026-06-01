const mongoose = require('mongoose');

/**
 * EventInvite — Tracks individual invitations for invite-only events.
 *
 * Each invite carries a unique, cryptographically-random token that is
 * embedded in a personalized link sent to the invitee.  Accepting the
 * invite (via the token) is a prerequisite for registering for an
 * invite-only event.
 *
 * Design decisions
 * ────────────────
 * • Token-based rather than email-list: prevents link-sharing abuse,
 *   supports RSVP tracking, and allows revoking individual invites.
 * • `expiresAt` defaults to the event's `endDateTime` so expired
 *   invites are automatically invalid after the event ends.
 * • Compound unique index on `{ eventId, email }` prevents duplicate
 *   invites to the same person for the same event.
 */
const EventInviteSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      // Optional now because an invite can be requested by a user (so no inviter)
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null, // Tracks which user requested the invite
    },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['requested', 'pending', 'accepted', 'declined', 'expired', 'revoked', 'rejected'],
      default: 'pending',
    },
    userNote: {
      type: String,
      trim: true,
      default: '',
    },
    adminNote: {
      type: String,
      trim: true,
      default: '',
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    declinedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

// One invite per email per event
EventInviteSchema.index({ eventId: 1, email: 1 }, { unique: true });

// Helper — check whether an invite is still actionable
EventInviteSchema.methods.isActionable = function () {
  if (this.status !== 'pending') return false;
  if (this.expiresAt && new Date() > this.expiresAt) return false;
  return true;
};

// Static — find a valid (pending + not-expired) invite by token
EventInviteSchema.statics.findValidByToken = function (token) {
  return this.findOne({
    token,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  });
};

// Static — check if an email has an accepted invite for an event
EventInviteSchema.statics.hasAcceptedInvite = async function (eventId, email) {
  const invite = await this.findOne({
    eventId,
    email: String(email).trim().toLowerCase(),
    status: 'accepted',
  });
  return Boolean(invite);
};

EventInviteSchema.set('toJSON', { virtuals: true });
EventInviteSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('EventInvite', EventInviteSchema);
