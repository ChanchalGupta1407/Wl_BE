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
    unique: true,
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
    enum: ["restaurant_manager", "admin", "referral_partner"],
    required: false,
    default: 'restaurant_manager'
  },
  restaurant_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Restaurant',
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
  }
}, {timestamps: true});

module.exports = mongoose.model('User', UserSchema);
