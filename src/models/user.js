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
    creditPoints: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('User', UserSchema);
