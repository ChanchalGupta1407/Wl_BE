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

    opening_time: { type: String, default: '09:00' },
    closing_time: { type: String, default: '18:00' },

    status: {
      type: String,
      enum: ['Open', 'Closed'],
      default: 'Closed',
      index: true,
    },
    weeklyAvailability: {
      type: Map,
      of: new mongoose.Schema({
        open: { type: String, default: '09:00' },
        close: { type: String, default: '18:00' },
        status: { type: String, default: 'Open' },
      }),
      default: {
        Monday: { open: '09:00', close: '18:00', status: 'Open' },
        Tuesday: { open: '09:00', close: '18:00', status: 'Open' },
        Wednesday: { open: '09:00', close: '18:00', status: 'Open' },
        Thursday: { open: '09:00', close: '18:00', status: 'Open' },
        Friday: { open: '09:00', close: '18:00', status: 'Open' },
        Saturday: { open: '09:00', close: '18:00', status: 'Closed' },
        Sunday: { open: '09:00', close: '18:00', status: 'Closed' },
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
    pricePerHour: {
      type: Number,
      default: 0,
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
      verificationResult: { type: String, default: '' },
      uploadedAt: { type: Date, default: Date.now },
    },

    tables: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Table' }],
    bookings: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Booking' }],
    customers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Customer' }],
    images: [{ type: String }],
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

    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],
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

        isCustom: { type: Boolean, required: true },
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Entity' },
        createdAt: { type: Date },
        updatedAt: { type: Date },
      },
    ],

    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submitted_at: { type: mongoose.Schema.Types.ObjectId, ref: 'Audit' },

    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

entitySchema.index({ location: '2dsphere' });

entitySchema.methods.updateRating = function (newRating) {
  this.totalRating += newRating;
  this.feedbackCount += 1;
  this.averageRating = this.totalRating / this.feedbackCount;
  return this.save();
};

const Entity = mongoose.model('Entity', entitySchema);
module.exports = Entity;
