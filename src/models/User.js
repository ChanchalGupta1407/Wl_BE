const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { 
    type: String, 
    required: true,
    trim: true
  },
  email: { 
    type: String, 
    required: true, 
    // unique: true,
    trim: true
  },
  password: { 
    type: String, 
    required: true 
  },
  contact_no: {
    type: String,
    trim: true
  },
  profile_img: {
    type: String,
  },
  role: {
    type: String,
    enum: ["entity_manager", "admin", "referral_partner", "professional"],
    required: true,
  },
  entity_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Entity',
    default: null,
  },
  referral_code: {
    type: String
  },
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  isNewUser: {
    type: Boolean,
    default: true
  },
  refreshToken: {
    type: String
  },
  wallet: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Wallet',
  },
  subscription: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subscription'
  },
  status: {
    type: String,
    enum: ["Block", "Unblock"],
    default: "Unblock"
  },
  isVerified: {
    type: Boolean,
    default: false
  },
}, {timestamps: true});

module.exports = mongoose.model('User', UserSchema);
