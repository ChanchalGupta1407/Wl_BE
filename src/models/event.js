const mongoose = require('mongoose');

const EventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    tagline: {
      type: String,
      trim: true,
      default: '',
    },
    description: {
      type: String,
      required: true,
    },
    category: [
      {
        type: String,
        trim: true,
      },
    ],
    date: {
      type: String, // YYYY-MM-DD
      required: true,
    },
    startTime: {
      type: String, // HH:mm
      required: true,
    },
    endTime: {
      type: String, // HH:mm
      required: true,
    },
    capacity: {
      type: Number,
      required: true,
      min: 1,
    },
    remainingSeats: {
      type: Number,
      required: true,
      min: 0,
    },
    pricingType: {
      type: String,
      enum: ['Free', 'Paid'],
      default: 'Free',
    },
    price: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['Pending Approval', 'Approved', 'Rejected', 'Cancelled'],
      default: 'Pending Approval',
      index: true,
    },
    venueApprovalStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    rules: {
      type: String,
      default: '',
    },
    // Legacy shared notes field kept for backward compatibility
    internalNotes: {
      type: String,
      default: '',
    },
    // Admin-only moderation notes
    adminNotes: {
      type: String,
      default: '',
    },
    // Venue/entity-only review notes
    venueNotes: {
      type: String,
      default: '',
    },
    // Optional structured offer tiers shown in the frontend
    groupingOffers: [
      {
        // Minimum group size to apply this tier
        people: { type: Number, min: 1, required: true },
        // Tier price per seat (or total as per your pricing rules)
        price: { type: Number, min: 0, default: 0 },
      },
    ],
    // Optional event questionnaire (stringified for MVP)
    questionnaire: {
      type: String,
      default: '',
    },
    // Optional coupons UI data
    coupons: [
      {
        code: { type: String, trim: true, default: '' },
        discountType: {
          type: String,
          enum: ['Percentage', 'Flat'],
          default: 'Percentage',
        },
        discountValue: { type: Number, min: 0, default: 0 },
        maxTotalUses: { type: Number, min: 0, default: 0 },
        maxUsesPerUser: { type: Number, min: 0, default: 0 },
        expiryDate: { type: String, default: '' },
        isActive: { type: Boolean, default: true },
      },
    ],
    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
      index: true,
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    image: {
      type: String,
      default: null,
    },
    images: [
      {
        type: String,
        trim: true,
      },
    ],
    // Location data for events (can be different from venue location)
    location: {
      search: { type: String, default: '' },
      fullAddress: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      postalCode: { type: String, default: '' },
    },
    visibility: {
      type: String,
      enum: ['public', 'private'],
      default: 'public',
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Virtual for getting the Entity's name/address if populated
EventSchema.virtual('venue', {
  ref: 'Entity',
  localField: 'venueId',
  foreignField: '_id',
  justOne: true,
});

// Virtual for getting the Host details
EventSchema.virtual('host', {
  ref: 'User',
  localField: 'hostId',
  foreignField: '_id',
  justOne: true,
});

// Virtual for fetching event registrations
EventSchema.virtual('attendees', {
  ref: 'EventRegistration',
  localField: '_id',
  foreignField: 'eventId',
});

// Enable virtuals in the JSON output
EventSchema.set('toJSON', { virtuals: true });
EventSchema.set('toObject', { virtuals: true });

const Event = mongoose.model('Event', EventSchema);
module.exports = Event;
