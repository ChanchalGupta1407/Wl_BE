const mongoose = require('mongoose');

const venuePresenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    date: {
      type: Date,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    checkedInAt: {
      type: Date,
      default: Date.now,
    },
    checkedOutAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

// Query: "Who is at this venue today?"
venuePresenceSchema.index({ entityId: 1, date: 1, isActive: 1 });

// Prevent duplicate check-ins: one user, one venue, one day
venuePresenceSchema.index({ userId: 1, entityId: 1, date: 1 }, { unique: true });

// TTL: auto-delete documents after 60 days to prevent collection bloat
venuePresenceSchema.index({ date: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

const VenuePresence = mongoose.model('VenuePresence', venuePresenceSchema);
module.exports = VenuePresence;
