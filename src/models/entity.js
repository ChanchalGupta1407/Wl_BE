const mongoose = require('mongoose');

const entitySchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, index: true },
    address: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    email: { type: String, trim: true },
    contact_no: { type: String, trim: true },
    description: { type: String, trim: true, default: '' },
    date: { type: Date },
    termsAccepted: { type: Boolean, default: false },
    termsAcceptedAt: { type: Date, default: null },

    status: {
      type: String,
      enum: ['Open', 'Closed'],
      default: 'Closed',
      index: true,
    },
    specialHours: {
      type: [
        new mongoose.Schema(
          {
            date: { type: String, required: true, index: true }, // Format: YYYY-MM-DD
            status: { type: String, enum: ['Open', 'Closed'], default: 'Closed' },
            shifts: {
              type: [
                new mongoose.Schema(
                  {
                    open: { type: String, required: true },
                    close: { type: String, required: true },
                  },
                  { _id: false },
                ),
              ],
              default: [],
            },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    weeklyAvailability: {
      type: Map,
      of: new mongoose.Schema(
        {
          status: { type: String, default: 'Open' },
          shifts: {
            type: [
              new mongoose.Schema(
                {
                  open: { type: String, required: true },
                  close: { type: String, required: true },
                },
                { _id: false },
              ),
            ],
            default: [{ open: '09:00', close: '18:00' }],
          },
        },
        { _id: false },
      ),
      default: {
        Monday: { shifts: [{ open: '09:00', close: '18:00' }], status: 'Open' },
        Tuesday: { shifts: [{ open: '09:00', close: '18:00' }], status: 'Open' },
        Wednesday: { shifts: [{ open: '09:00', close: '18:00' }], status: 'Open' },
        Thursday: { shifts: [{ open: '09:00', close: '18:00' }], status: 'Open' },
        Friday: { shifts: [{ open: '09:00', close: '18:00' }], status: 'Open' },
        Saturday: { shifts: [], status: 'Closed' },
        Sunday: { shifts: [], status: 'Closed' },
      },
    },
    activity_status: {
      type: String,
      enum: ['Active', 'Deactive'],
      default: 'Deactive',
      index: true,
    },
    audit_status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Accepted'],
      default: 'Pending',
      index: true,
    },
    allowIndividualBooking: {
      type: Boolean,
      default: false,
    },
    allowEventHosting: {
      type: Boolean,
      default: true,
    },
    pricePerHour: {
      type: Number,
      default: 150,
      min: 0,
      set: (v) => Math.round(v * 100) / 100,
    },
    pricePerDay: {
      type: Number,
      default: 0,
      min: 0,
      set: (v) => Math.round(v * 100) / 100,
    },
    pricePerMonth: {
      type: Number,
      default: 0,
      min: 0,
      set: (v) => Math.round(v * 100) / 100,
    },
    venueTier: {
      type: String,
      enum: ['standard', 'premium', 'vip'],
      default: 'standard',
    },
    isFoodOrderingMandatory: {
      type: Boolean,
      default: false,
    },
    minimumFoodSpend: {
      type: Number,
      default: 0,
    },

    wifi: {
      ssid: { type: String },
      password: { type: String, select: false },
    },

    feedback: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Feedback',
        required: false,
      },
    ],

    amenities: [
      {
        amenity: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'MasterData',
          required: true,
        },
        status: {
          type: String,
          enum: ['Pending', 'Approved', 'Rejected'],
          default: 'Pending',
        },
        isVerified: { type: Boolean, default: false },
        bedrockVerified: { type: Boolean, default: false },
        localAiVerified: { type: Boolean, default: false },
        imageUrl: { type: String },
        verificationResult: { type: String, default: '' },
      },
    ],

    spacetypes: [
      {
        spacetype: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'MasterData',
          required: true,
        },
        status: {
          type: String,
          enum: ['Pending', 'Approved', 'Rejected'],
          default: 'Pending',
        },
        imageUrl: { type: String },
        isVerified: { type: Boolean, default: false },
        bedrockVerified: { type: Boolean, default: false },
        localAiVerified: { type: Boolean, default: false },
        verificationResult: { type: String, default: '' },
      },
    ],

    // ✅ ADD GST SUPPORT
    gst: {
      gstNumber: { type: String },
      fileUrl: { type: String },
      status: {
        type: String,
        enum: ['Pending', 'Approved', 'Rejected'],
        default: 'Pending',
      },
      isVerified: { type: Boolean, default: false },
      bedrockVerified: { type: Boolean, default: false },
      localAiVerified: { type: Boolean, default: false },
      verificationResult: { type: String, default: '' },
      uploadedAt: { type: Date, default: Date.now },
    },

    tables: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Table' }],
    bookings: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }],
    customers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Customer' }],
    images: [{ type: String }],
    optimizedImages: [{ type: String }],
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    activeSubscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActiveSubscription',
    },
    walletBalance: {
      type: Number, // Storing in smallest currency unit (e.g., paise)
      required: true,
      default: 0,
      min: 0, // Ensure non-negative balance
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} is not an integer. walletBalance must be an integer (in paise).',
      },
    },

    // Bank Details for Payouts
    bankDetails: {
      accountNumber: { type: String, trim: true },
      ifsc: { type: String, trim: true },
      beneficiaryName: { type: String, trim: true },
    },

    // Razorpay Account Details
    razorpayAccount: {
      contactId: { type: String, trim: true }, // Razorpay Contact ID
      fundAccountId: { type: String, trim: true }, // Razorpay Fund Account ID
    },

    cashoutFrequency: {
      type: String,
      enum: ['Manual', 'Weekly', 'Biweekly', 'Monthly'],
      default: 'Manual',
    },
    lastCashoutDate: { type: Date, default: null },

    // GeoJSON location for 2dsphere geospatial queries
    // IMPORTANT: GeoJSON coordinates are stored as [longitude, latitude]
    // This is the OPPOSITE of Google Maps' (lat, lng) convention.
    // When reading: coordinates[0] = longitude, coordinates[1] = latitude
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude] — GeoJSON standard
        required: false,
      },
    },
    keyHighlights: [
      {
        _id: { type: mongoose.Schema.Types.ObjectId },
        name: { type: String },
        label: { type: String },
        icon: { type: String, required: true },
        color: { type: String },

        image: { type: String, default: null },
        isCustom: { type: Boolean, required: true },
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Entity' },
        createdAt: { type: Date },
        updatedAt: { type: Date },
      },
    ],

    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    referralId: { type: mongoose.Schema.Types.ObjectId, ref: 'Referral', default: null },
    submitted_at: { type: mongoose.Schema.Types.ObjectId, ref: 'Audit' },

    // Onboarding Payment Tracking
    onboardingPayment: {
      status: {
        type: String,
        enum: ['pending', 'completed', 'waived'],
        default: 'pending',
      },
      orderId: { type: String }, // Razorpay order ID
      paymentId: { type: String }, // Razorpay payment ID
      amount: { type: Number, default: 1000 }, // Amount in INR
      paidAt: { type: Date },
      plan: {
        type: String, // Dynamic now
      },
      planId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Plan',
      },
      pricingOptionId: {
        type: mongoose.Schema.Types.ObjectId,
      },
      duration: {
        type: String, // Dynamic now
      },
      exactExpiryDate: { type: Date },
      subscriptionStartDate: { type: Date },
      subscriptionExpiryDate: { type: Date },
      isTrial: { type: Boolean, default: false },
      billingType: { type: String, enum: ['recurring', 'one_time'] },
      workleisureSubscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ActiveSubscription' },
      razorpaySubscriptionId: { type: String, trim: true },
    },

    kitchenStatus: {
      type: String,
      enum: ['normal', 'busy'],
      default: 'normal',
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);
entitySchema.set('toJSON', {
  virtuals: true,
  transform: function (doc, ret) {
    delete ret.wifi;
    return ret;
  },
});

entitySchema.set('toObject', {
  virtuals: true,
  transform: function (doc, ret) {
    delete ret.wifi;
    return ret;
  },
});

entitySchema.index({ location: '2dsphere' });
entitySchema.index({ isDeleted: 1, audit_status: 1 });

// --- Soft-delete query middleware ---
// Automatically filters out soft-deleted entities from all find queries.
// To include deleted docs, pass { _includeDeleted: true } in query options.
entitySchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
entitySchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

// --- Virtual: isOpenNow ---
entitySchema.virtual('isOpenNow').get(function () {
  const { getEntityTimeStatus } = require('../utils/currentStatus');
  return getEntityTimeStatus(this) === 'Open';
});

const Entity = mongoose.model('Entity', entitySchema);
module.exports = Entity;
