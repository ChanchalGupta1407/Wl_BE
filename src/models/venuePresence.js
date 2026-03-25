/**
 * @swagger
 * components:
 *   schemas:
 *     VenuePresence:
 *       type: object
 *       required:
 *         - userId
 *         - entityId
 *         - date
 *       properties:
 *         _id:
 *           type: string
 *           description: Auto-generated ID
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user who checked in
 *           example: 60d0fe4f5311236168a109c1
 *         entityId:
 *           type: string
 *           description: ID of the venue (Entity)
 *           example: 60d0fe4f5311236168a109c2
 *         bookingId:
 *           type: string
 *           description: ID of the associated booking (if auto-prompted)
 *           example: 60d0fe4f5311236168a109c3
 *         date:
 *           type: string
 *           format: date
 *           description: UTC date of check-in (no time component)
 *           example: "2026-03-20"
 *         isActive:
 *           type: boolean
 *           description: Whether the user is currently visible at this venue
 *           example: true
 *         checkedInAt:
 *           type: string
 *           format: date-time
 *           description: Exact time the user checked in
 *           example: "2026-03-20T10:00:00.000Z"
 *         checkedOutAt:
 *           type: string
 *           format: date-time
 *           description: Exact time the user checked out (null if still active)
 *           example: null
 */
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
