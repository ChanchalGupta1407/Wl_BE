const mongoose = require('mongoose');

const EventRegistrationSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookedSeats: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    seatPrice: {
      type: Number,
      default: 0,
      min: 0,
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    couponCode: {
      type: String,
      default: '',
      trim: true,
    },
    couponDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    vipDiscount: {
      type: Number,
      default: 0,
      min: 0,
    },
    groupOfferPeople: {
      type: Number,
      default: null,
      min: 1,
    },
    // Stable identity of the purchased tier. Survives a host renaming the tier afterwards.
    ticketTierId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    // Receipt snapshot: what the attendee actually bought, as it was named at purchase time.
    // Deliberately NOT re-derived from the event later — the pass, the email and the export must
    // all say the same thing even if the host renames the tier.
    ticketCategory: {
      type: String,
      default: 'General',
      trim: true,
    },
    paymentStatus: {
      type: String,
      enum: ['Free', 'Pending', 'Paid', 'Failed'],
      default: 'Free',
    },
    paymentMethod: {
      type: String,
      default: '', // e.g., 'online', 'free'
    },
    joinedStatus: {
      type: String,
      enum: ['Confirmed', 'Cancelled'],
      default: 'Confirmed',
    },
    // Payment Gateway Fields (for online payments)
    orderId: {
      type: String,
      required: false, // Only for paid registrations
    },
    paymentId: {
      type: String,
      required: false, // Only after payment success
    },
    razorpaySignature: {
      type: String,
      required: false, // Only after payment success
    },
    // Track actual paid amount (after discounts if any)
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Store raw Razorpay payment details
    rawRazorpayDetails: {
      type: mongoose.Schema.Types.Mixed,
      required: false,
    },
    reminderEmailsSent: {
      threeDays: { type: Boolean, default: false },
      oneDay: { type: Boolean, default: false },
      fourHours: { type: Boolean, default: false },
    },
    // QR scan / venue check-in tracking
    checkedIn: {
      type: Boolean,
      default: false,
    },
    checkedInAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

// Virtual for accessing user details automatically when populated
EventRegistrationSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true,
});

// Virtual for accessing event details automatically when populated
EventRegistrationSchema.virtual('event', {
  ref: 'Event',
  localField: 'eventId',
  foreignField: '_id',
  justOne: true,
});

// Prevent duplicate registrations for the same event by the same user
EventRegistrationSchema.index({ eventId: 1, userId: 1 }, { unique: true });

EventRegistrationSchema.set('toJSON', { virtuals: true });
EventRegistrationSchema.set('toObject', { virtuals: true });

const EventRegistration = mongoose.model('EventRegistration', EventRegistrationSchema);
module.exports = EventRegistration;
