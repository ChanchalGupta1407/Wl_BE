const { unique } = require('@tensorflow/tfjs');
const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    contact_no: {
      type: String,
      trim: true,
      unique: true,
    },
    address: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    profile_img: {
      type: String,
    },
    role: {
      type: String,
      enum: [
        'entity_manager',
        'admin',
        'referral_partner',
        'professional',
        'organisation',
        'employee',
        'org_admin',
        'archived_employee',
        'manager',
      ],
      required: true,
      index: true,
    },
    entity_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
      index: true,
    },
    referral_code: {
      type: String,
    },
    referredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    isNewUser: {
      type: Boolean,
      default: true,
    },
    refreshToken: {
      type: String,
    },
    activeSubscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActiveSubscription',
    },
    // For individual professionals to redeem against F&B
    creditsBalance: {
      type: Number,
      default: 0,
    },
    // Link to the organisation if the user is an employee
    organisation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organisation',
      default: null,
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    otp: {
      type: String,
      default: null,
    },
    otpExpiry: {
      type: Date,
      default: null,
    },
    fcmToken: {
      type: String,
      default: null,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    designation: {
      type: String,
      trim: true,
    },
    employeeId: {
      type: String,
      unique: true,
      sparse: true, // Allows null values to not be unique
      trim: true,
    },
    dob: {
      type: Date,
    },
    workLocation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    bio: {
      type: String,
      default: null,
    },
    monthlyCreditPoints: {
      type: Number,
      default: 0,
    },
    creditPoints: {
      type: Number,
      default: 0,
    },
    isDeleted: {
      // ✅ Added for soft delete
      type: Boolean,
      default: false,
      index: true,
    },
    notificationPreferences: {
      receivePushNotifications: {
        type: Boolean,
        default: true,
      },
      receiveEmailNotifications: {
        type: Boolean,
        default: true,
      },
      receiveSmsNotifications: {
        type: Boolean,
        default: true,
      },
      preferredChannels: {
        type: [String],
        enum: ['push', 'email', 'sms'],
        default: ['push'], // Default to push notifications
      },
      // Granular control over notification types
      notificationTypes: {
        booking: { type: Boolean, default: true },
        promotional: { type: Boolean, default: true },
        general: { type: Boolean, default: true },
        invitation: { type: Boolean, default: true },
        // Add other notification types from NOTIFICATION_TYPES as needed
      },
      quietHours: {
        enabled: { type: Boolean, default: false },
        startTime: { type: String, default: '22:00' }, // e.g., "22:00"
        endTime: { type: String, default: '08:00' }, // e.g., "08:00"
      },
    },
  },
  { timestamps: true },
);
UserSchema.index({ createdAt: 1 });

module.exports = mongoose.model('User', UserSchema);
