const mongoose = require('mongoose');

const referralSchema = new mongoose.Schema({
  referrer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  referredEntity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Entity',
    required: true,
  },
  referralCodeUsed: {
    type: String,
    required: true,
    trim: true,
  },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Paid'],
    default: 'Pending',
  },
  earnings: {
    type: Number,
    default: 0,
  },
  onboardingCharge: {
    type: Number,
    default: 0,
  },
  payoutStatus: {
    type: String,
    enum: ['Pending', 'Paid'],
    default: 'Pending',
  },
  referredAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Referral', referralSchema);
