const mongoose = require('mongoose');
const { asValidDate, pad2 } = require('../utils/eventUtils');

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
    highlights: [
      {
        type: String,
        trim: true,
      },
    ],
    category: [
      {
        type: String,
        trim: true,
      },
    ],
    startDateTime: {
      type: Date,
      required: true,
      index: true,
      // Stored in UTC. Frontend converts to local time for display using getHours()/getMinutes()
    },
    endDateTime: {
      type: Date,
      required: true,
      index: true,
      // Stored in UTC. Frontend converts to local time for display using getHours()/getMinutes()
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
      enum: ['Pending Approval', 'Approved', 'Rejected', 'Cancelled', 'Completed'],
      default: 'Pending Approval',
      index: true,
    },
    termsAccepted: {
      type: Boolean,
      required: true,
      default: false,
    },
    platformFeePaymentId: {
      type: String,
      default: null,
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
    // Internal ops/context notes for staff workflows; not the same as moderation feedback.
    internalNotes: {
      type: String,
      default: '',
    },
    // Admin moderation rationale communicated during approve/reject/cancel flows.
    adminNotes: {
      type: String,
      default: '',
    },
    // Venue/entity-only review notes
    venueNotes: {
      type: String,
      default: '',
    },
    changeRequest: {
      status: {
        type: String,
        enum: ['none', 'pending', 'completed'],
        default: 'none',
      },
      requestedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      requestedAt: {
        type: Date,
        default: null,
      },
      sections: {
        type: String,
        default: '',
      },
      details: {
        type: String,
        default: '',
      },
      requestedFields: [
        {
          key: {
            type: String,
            trim: true,
            default: '',
          },
          label: {
            type: String,
            trim: true,
            default: '',
          },
          value: {
            type: String,
            trim: true,
            default: '',
          },
        },
      ],
      images: [
        {
          type: String,
          trim: true,
        },
      ],
      resolvedAt: {
        type: Date,
        default: null,
      },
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
    // Multiple ticketing categories (VIP, General, etc.)
    ticketTiers: [
      {
        categoryName: { type: String, trim: true, required: true }, // e.g., 'VIP', 'General'
        price: { type: Number, min: 0, required: true }, // Base price for this category
        description: { type: String, trim: true, default: '' }, // Sales copy shown to buyers
        perks: [{ type: String, trim: true }], // "Includes:" bullet list shown to buyers
        groupingOffers: [
          {
            people: { type: Number, min: 2, required: true },
            price: { type: Number, min: 0, required: true }, // Group discount price per seat
          },
        ],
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
          enum: ['Percentage', 'Value', 'Flat'],
          default: 'Percentage',
        },
        discountValue: { type: Number, min: 0, default: 0 },
        maxTotalUses: { type: Number, min: 0, default: 0 },
        maxUsesPerUser: { type: Number, min: 0, default: 0 },
        expiryDateTime: { type: String, default: '' },
        isActive: { type: Boolean, default: true },
        isHidden: { type: Boolean, default: false },
      },
    ],
    venueId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
      index: true,
    },
    venueName: {
      type: String,
      trim: true,
      default: '',
    },
    venueAddress: {
      type: String,
      trim: true,
      default: '',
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
    // Primary cover image derived from the first item in `images`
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
      country: { type: String, default: 'India' },
      postalCode: { type: String, default: '' },
    },
    visibility: {
      type: String,
      enum: ['public', 'private', 'invite_only'],
      default: 'public',
    },
    source: {
      type: String,
      trim: true,
      default: '',
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    isVipOnly: {
      type: Boolean,
      default: false,
    },
    hostReminderEmailsSent: {
      threeDays: { type: Boolean, default: false },
      oneDay: { type: Boolean, default: false },
      fourHours: { type: Boolean, default: false },
    },
    eventBroadcastFourHoursSent: {
      type: Boolean,
      default: false,
    },
    thankYouEmailSent: {
      type: Boolean,
      default: false,
    },
    thankYouEmailRetryCount: {
      type: Number,
      default: 0,
    },
    allowBroadcast: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

EventSchema.pre('validate', function (next) {
  try {
    const startDateTime = asValidDate(this.startDateTime);
    const endDateTime = asValidDate(this.endDateTime);

    // Ensure both timestamps are valid
    if (!(startDateTime instanceof Date) || Number.isNaN(startDateTime.getTime())) {
      return next(new Error('startDateTime must be a valid date'));
    }

    if (!(endDateTime instanceof Date) || Number.isNaN(endDateTime.getTime())) {
      return next(new Error('endDateTime must be a valid date'));
    }

    if (endDateTime <= startDateTime) {
      return next(new Error('endDateTime must be later than startDateTime'));
    }

    this.startDateTime = startDateTime;
    this.endDateTime = endDateTime;

    // Normalize images
    this.images = Array.isArray(this.images) ? this.images.filter(Boolean) : [];
    if (!this.images.length && this.image) {
      this.images = [this.image];
    }
    this.image = this.image || this.images[0] || null;

    next();
  } catch (error) {
    next(error);
  }
});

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

// Index for events-per-venue listing
EventSchema.index({ venueId: 1, status: 1 });

// --- Soft-delete query middleware ---
EventSchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
EventSchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

// --- Query Helpers ---
EventSchema.query.populateForType = function (type = 'admin') {
  const venuePopulate = {
    path: 'venue',
    select: 'name address location images keyHighlights status activity_status audit_status',
    populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
  };

  const hostPopulate = {
    path: 'host',
    select: 'name email profile_img role',
  };

  const attendeesPopulate =
    type === 'public'
      ? { path: 'attendees', populate: { path: 'userId', select: 'name profile_img' } }
      : { path: 'attendees', populate: { path: 'userId', select: 'name email profile_img' } };

  return this.populate(venuePopulate).populate(hostPopulate).populate(attendeesPopulate);
};

const Event = mongoose.model('Event', EventSchema);
module.exports = Event;
