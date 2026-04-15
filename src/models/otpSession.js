const mongoose = require('mongoose');

const otpSessionSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otp: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    lastSentAt: {
      type: Date,
      default: Date.now,
    },
    metadata: {
      action: String,
      source: String,
      eventTitle: String,
      name: String,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  }
);

// Method: Check rate limiting (60s cooldown)
otpSessionSchema.methods.isRateLimited = function () {
  const cooldownMs = 60 * 1000;
  return Date.now() - this.lastSentAt.getTime() < cooldownMs;
};

// Method: Verify OTP with security logic
otpSessionSchema.methods.verifyOtp = function (code) {
  // 1. Check if expired
  if (this.expiresAt < new Date()) {
    return { success: false, message: 'OTP expired' };
  }

  // 2. Check max attempts
  if (this.attempts >= 3) {
    return { success: false, message: 'Too many invalid attempts', shouldDelete: true };
  }

  // 3. Match code (including Master OTP for non-production)
  const isMasterOtp = process.env.NODE_ENV !== 'production' && code === '787742';
  const isMatch = this.otp === String(code).trim() || isMasterOtp;

  if (isMatch) {
    return { success: true };
  }

  // 4. Increment attempts on failure
  this.attempts += 1;
  const remaining = 3 - this.attempts;
  
  return { 
    success: false, 
    message: remaining > 0 ? `Invalid OTP. ${remaining} attempts remaining.` : 'Too many attempts',
    shouldDelete: remaining <= 0 
  };
};

// Pre-save hook: Ensure lastSentAt is updated if OTP is modified
otpSessionSchema.pre('save', function (next) {
  if (this.isModified('otp')) {
    this.lastSentAt = new Date();
    this.attempts = 0; // Reset attempts for new OTP
  }
  next();
});

const OtpSession = mongoose.model('OtpSession', otpSessionSchema);
module.exports = OtpSession;
