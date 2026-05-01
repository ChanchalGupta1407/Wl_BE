/**
 * @swagger
 * components:
 *   schemas:
     Entity:
       type: object
       required:
         - name
         - walletBalance
       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the entity
 *           example: 60d0fe4f5311236168a109c0
 *         name:
 *           type: string
 *           description: Name of the entity (e.g., restaurant, cafe)
 *           example: The Grand Cafe
 *         address:
 *           type: string
 *           description: ID of the associated address
 *           example: 60d0fe4f5311236168a109c1
 *         email:
 *           type: string
 *           format: email
 *           description: Contact email of the entity
 *           example: info@grandcafe.com
 *         contact_no:
 *           type: string
 *           description: Contact number of the entity
 *           example: "+919876543210"
 *         date:
 *           type: string
 *           format: date
 *           description: Date associated with the entity (e.g., establishment date)
 *           example: 2020-01-15
 *         termsAccepted:
 *           type: boolean
 *           description: Indicates if terms and conditions are accepted
 *           example: true
 *         termsAcceptedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when terms were accepted
 *           example: 2020-01-15T10:00:00.000Z
 *         opening_time:
 *           type: string
 *           description: Daily opening time (HH:MM format)
 *           example: "09:00"
 *         closing_time:
 *           type: string
 *           description: Daily closing time (HH:MM format)
 *           example: "18:00"
 *         status:
 *           type: string
 *           enum: [Open, Closed]
 *           description: Current operational status of the entity
 *           example: Open
 *         weeklyAvailability:
 *           type: object
 *           description: Weekly availability schedule, where keys are days of the week (Monday-Sunday) and values are objects with open, close, and status properties.
 *           example:
 *             Monday:
 *               open: "09:00"
 *               close: "18:00"
 *               status: "Open"
 *             Tuesday:
 *               open: "09:00"
 *               close: "18:00"
 *               status: "Open"
 *         activity_status:
 *           type: string
 *           enum: [Active, Deactive]
 *           description: Activity status of the entity
 *           example: Active
 *         audit_status:
 *           type: string
 *           enum: [Pending, Approved, Rejected, Accepted]
 *           description: Audit status of the entity
 *           example: Approved
 *         allowIndividualBooking:
 *           type: boolean
 *           description: Indicates if individual bookings are allowed
 *           example: true
 *         pricePerHour:
 *           type: number
 *           format: float
 *           description: Price per hour for booking
 *           example: 100.50
 *         pricePerDay:
 *           type: number
 *           format: float
 *           description: Price per day for booking
 *           example: 800.00
 *         pricePerMonth:
 *           type: number
 *           format: float
 *           description: Price per month for booking
 *           example: 15000.00
 *         feedback:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Feedback IDs associated with the entity
 *           example: ["60d0fe4f5311236166a109c2"]
 *         amenities:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               amenity: { type: string, description: "ID of the amenity", example: "60d0fe4f5311236168a109c3" }
 *               status: { type: string, enum: [Pending, Approved, Rejected], example: "Approved" }
 *               isVerified: { type: boolean, example: true }
 *               imageUrl: { type: string, example: "https://example.com/amenity.jpg" }
 *               verificationResult: { type: string, example: "VERIFIED" }
 *           description: List of amenities offered by the entity
 *         spacetypes:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               spacetype: { type: string, description: "ID of the space type", example: "60d0fe4f5311236168a109c4" }
 *               status: { type: string, enum: [Pending, Approved, Rejected], example: "Approved" }
 *               imageUrl: { type: string, example: "https://example.com/spacetype.jpg" }
 *               isVerified: { type: boolean, example: true }
 *               verificationResult: { type: string, example: "VERIFIED" }
 *           description: List of space types available at the entity
 *         gst:
 *           type: object
 *           properties:
 *             gstNumber: { type: string, example: "22AAAAA0000A1Z5" }
 *             fileUrl: { type: string, example: "https://example.com/gst.pdf" }
 *             status: { type: string, enum: [Pending, Approved, Rejected], example: "Approved" }
 *             isVerified: { type: boolean, example: true }
 *             verificationResult: { type: string, example: "VERIFIED" }
 *             uploadedAt: { type: string, format: "date-time", example: "2025-12-01T10:00:00.000Z" }
 *           description: GST details of the entity
 *         tables:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Table IDs associated with the entity
 *           example: ["60d0fe4f5311236168a109c5"]
 *         bookings:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Booking IDs associated with the entity
 *           example: ["60d0fe4f5311236168a109c6"]
 *         customers:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of Customer IDs associated with the entity
 *           example: ["60d0fe4f5311236168a109c7"]
 *         images:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of image URLs for the entity
 *           example: ["https://example.com/entity_img1.jpg", "https://example.com/entity_img2.jpg"]
 *         optimizedImages:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of optimized (WebP) image URLs for the entity
 *           example: ["https://example.com/entity_img1_optimized.webp"]
 *         owner:
 *           type: string
 *           description: ID of the User who owns this entity
 *           example: 60d0fe4f5311236168a109c8
 *         activeSubscription:
 *           type: string
 *           description: ID of the active subscription
 *           example: 60d0fe4f5311236168a109c9
 *         walletBalance:
 *           type: number
 *           description: Wallet balance of the entity (in smallest currency unit, e.g., paise)
 *           example: 100000
 *         location:
 *           type: object
 *           properties:
 *             type: { type: string, enum: [Point], example: "Point" }
 *             coordinates: { type: array, items: { type: number }, example: [77.123, 28.456] }
 *           description: GeoJSON Point for entity location
 *         keyHighlights:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               _id: { type: string, example: "60d0fe4f5311236168a109d0" }
 *               name: { type: string, example: "Free WiFi" }
 *               label: { type: string, example: "Free WiFi" }
 *               icon: { type: string, example: "wifi-icon.png" }
 *               color: { type: string, example: "#007bff" }
 *               isCustom: { type: boolean, example: false }
 *               createdBy: { type: string, example: "60d0fe4f5311236168a109d1" }
 *               entityId: { type: string, example: "60d0fe4f5311236168a109c0" }
 *               createdAt: { type: string, format: "date-time", example: "2025-12-01T10:00:00.000Z" }
 *               updatedAt: { type: string, format: "date-time", example: "2025-12-01T11:00:00.000Z" }
 *           description: Key highlights or features of the entity
 *         referredBy:
 *           type: string
 *           description: ID of the User who referred this entity
 *           example: 60d0fe4f5311236168a109d2
 *         submitted_at:
 *           type: string
 *           description: ID of the associated Audit record
 *           example: 60d0fe4f5311236168a109d3
 *         isDeleted:
 *           type: boolean
 *           description: Flag for soft deletion
 *           example: false
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the entity was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the entity was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
/**
 * @swagger
 * components:
 *   schemas:
 *     AuditItem:
 *       type: object
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the audited item (e.g., amenityId, spacetypeId)
 *           example: 60d0fe4f5311236168a109c0
 *         status:
 *           type: string
 *           enum: [Pending, Approved, Rejected]
 *           description: The audit status of the item
 *           example: Approved
 *         isVerified:
 *           type: boolean
 *           description: Indicates if the item has been verified
 *           example: true
 *         imageUrl:
 *           type: string
 *           description: URL of the image associated with the item (if any)
 *           example: https://example.com/image.jpg
 *         verificationResult:
 *           type: string
 *           description: Result of the verification process
 *           example: VERIFIED
 *         gstNumber:
 *           type: string
 *           description: GST number (only for GST audit items)
 *           example: 22AAAAA0000A1Z5
 *         fileUrl:
 *           type: string
 *           description: URL of the GST file (only for GST audit items)
 *           example: https://example.com/gst.pdf
 *         uploadedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the item was uploaded (only for GST audit items)
 *           example: 2025-12-01T10:00:00.000Z
 */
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
        new mongoose.Schema({
          date: { type: String, required: true, index: true }, // Format: YYYY-MM-DD
          status: { type: String, enum: ['Open', 'Closed'], default: 'Closed' },
          shifts: {
            type: [
              new mongoose.Schema({
                open: { type: String, required: true },
                close: { type: String, required: true },
              }, { _id: false }),
            ],
            default: [],
          },
        }, { _id: false }),
      ],
      default: [],
    },
    weeklyAvailability: {
      type: Map,
      of: new mongoose.Schema({
        status: { type: String, default: 'Open' },
        shifts: {
          type: [
            new mongoose.Schema({
              open: { type: String, required: true },
              close: { type: String, required: true },
            }, { _id: false }),
          ],
          default: [{ open: '09:00', close: '18:00' }],
        },
      }, { _id: false }),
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
      enum: ['standard', 'premium'],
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
      amount: { type: Number, default: 100000 }, // Amount in INR
      paidAt: { type: Date },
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
  const now = new Date();
  const currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const todayStr = now.toISOString().split('T')[0];

  // 1. Check special hours first
  if (this.specialHours && this.specialHours.length > 0) {
    const specialDay = this.specialHours.find((sh) => sh.date === todayStr);
    if (specialDay) {
      if (specialDay.status === 'Closed') return false;
      if (!specialDay.shifts || specialDay.shifts.length === 0) return false;
      return specialDay.shifts.some((shift) => {
        const [openH, openM] = (shift.open || '00:00').split(':').map(Number);
        const [closeH, closeM] = (shift.close || '23:59').split(':').map(Number);
        const openMin = openH * 60 + openM;
        const closeMin = closeH * 60 + closeM;
        if (closeMin < openMin) {
          // Overnight
          return currentMinutes >= openMin || currentMinutes <= closeMin;
        }
        return currentMinutes >= openMin && currentMinutes <= closeMin;
      });
    }
  }

  // 2. Check weekly availability
  if (!this.weeklyAvailability) return false;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const today = days[now.getUTCDay()];
  const todayAvail =
    this.weeklyAvailability instanceof Map
      ? this.weeklyAvailability.get(today)
      : this.weeklyAvailability?.[today];

  if (!todayAvail || todayAvail.status === 'Closed') return false;

  // Fallback for pre-migration data
  const shifts =
    todayAvail.shifts && todayAvail.shifts.length > 0
      ? todayAvail.shifts
      : todayAvail.open && todayAvail.close
      ? [{ open: todayAvail.open, close: todayAvail.close }]
      : [];

  if (shifts.length === 0) return false;

  return shifts.some((shift) => {
    const [openH, openM] = (shift.open || '00:00').split(':').map(Number);
    const [closeH, closeM] = (shift.close || '23:59').split(':').map(Number);
    const openMin = openH * 60 + openM;
    const closeMin = closeH * 60 + closeM;
    if (closeMin < openMin) {
      // Overnight
      return currentMinutes >= openMin || currentMinutes <= closeMin;
    }
    return currentMinutes >= openMin && currentMinutes <= closeMin;
  });
});

const Entity = mongoose.model('Entity', entitySchema);
module.exports = Entity;
