const { generateReferralCode } = require('../utils/referralCodeGenerator');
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
      required: function () {
        return this.authProvider !== 'google';
      },
    },
    passwordSetByUser: {
      type: Boolean,
      default: true,
    },
    contact_no: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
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
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    photoURL: {
      type: String,
      default: null,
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
    tourCompleted: {
      type: Boolean,
      default: false,
    },
    tourLastSkippedAt: {
      type: Date,
      default: null,
    },
    refreshToken: {
      type: String,
    },
    activeSubscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActiveSubscription',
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
    devices: [
      {
        fcmToken: { type: String, required: true },
        platform: { type: String, enum: ['android', 'ios', 'web'], default: 'web' },
        lastUsed: { type: Date, default: Date.now },
      },
    ],
    isVerified: {
      type: Boolean,
      default: false,
    },
    isLead: {
      type: Boolean,
      default: false,
      index: true,
    },
    leadStatus: {
      type: String,
      enum: ['New', 'Contacted', 'Meeting/Demo', 'Negotiation', 'Converted', 'Lost'],
      default: 'New',
    },
    leadSource: {
      type: String,
      trim: true,
      default: 'Email OTP',
    },
    leadOwner: {
      type: String,
      trim: true,
      default: null,
    },
    leadCity: {
      type: String,
      trim: true,
      default: null,
    },
    leadTags: {
      type: [String],
      default: [],
    },
    leadNotes: {
      type: String,
      trim: true,
      default: null,
    },
    leadNextFollowUp: {
      type: Date,
      default: null,
    },
    leadLastActivity: {
      type: Date,
      default: null,
    },
    leadActivities: {
      type: [
        {
          type: {
            type: String,
            enum: ['system', 'note'],
            default: 'system',
          },
          text: {
            type: String,
            required: true,
            trim: true,
          },
          date: {
            type: Date,
            default: Date.now,
          },
          actor: {
            type: String,
            trim: true,
            default: 'admin',
          },
        },
      ],
      default: [],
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
    company: {
      type: String,
      trim: true,
      default: null,
    },
    linkedin: {
      type: String,
      trim: true,
      default: null,
    },
    instagram: {
      type: String,
      trim: true,
      default: null,
    },
    website: {
      type: String,
      trim: true,
      default: null,
    },
    communitySettings: {
      defaultVisibility: {
        type: Boolean,
        default: true,
      },
      hideMyRegularStatus: {
        type: Boolean,
        default: false,
      },
      regularsOptOut: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Entity',
        },
      ],
    },
    monthlyCreditPoints: {
      type: Number,
      default: 0,
    },
    walletBalance: {
      type: Number, // Storing in smallest currency unit (e.g., paise)
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} is not an integer. walletBalance must be an integer (in paise).',
      },
    },
    bankDetails: {
      accountNumber: { type: String, trim: true },
      ifsc: { type: String, trim: true },
      beneficiaryName: { type: String, trim: true },
    },
    razorpayAccount: {
      contactId: { type: String, trim: true },
      fundAccountId: { type: String, trim: true },
    },
    cashoutFrequency: {
      type: String,
      enum: ['Manual', 'Weekly', 'Biweekly', 'Monthly'],
      default: 'Manual',
    },
    lastCashoutDate: { type: Date, default: null },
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
      receiveWhatsappNotifications: {
        type: Boolean,
        default: true,
      },
      preferredChannels: {
        type: [String],
        enum: ['push', 'email', 'sms', 'whatsapp'],
        default: ['push'], // Default to push notifications
      },
      // Granular control over notification types
      notificationTypes: {
        booking: { type: Boolean, default: true },
        promotional: { type: Boolean, default: true },
        general: { type: Boolean, default: true },
        invitation: { type: Boolean, default: true },
        eventBroadcasts: { type: Boolean, default: true },
        // Add other notification types from NOTIFICATION_TYPES as needed
      },
      quietHours: {
        type: 'object',
        properties: {
          enabled: { type: Boolean, example: false },
          startTime: { type: String, example: '22:00' },
          endTime: { type: String, example: '08:00' },
        },
      },
    },
    wishlist: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Entity',
      },
    ],
    lastVerificationReminderSentAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);
UserSchema.index({ createdAt: 1 });

// Virtual for backward compatibility: returns the fcmToken of the most recently used device
UserSchema.virtual('fcmToken').get(function () {
  if (this.devices && this.devices.length > 0) {
    // Sort by lastUsed descending and return the first one's token
    const sorted = [...this.devices].sort((a, b) => b.lastUsed - a.lastUsed);
    return sorted[0].fcmToken;
  }
  return null;
});

// Ensure virtuals are serialized
UserSchema.set('toJSON', { virtuals: true });
UserSchema.set('toObject', { virtuals: true });

// --- TTL index for auto-clearing expired OTPs ---
UserSchema.index(
  { otpExpiry: 1 },
  { expireAfterSeconds: 0, partialFilterExpression: { otp: { $type: 'string' } } },
);

// --- Soft-delete query middleware ---
UserSchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
UserSchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

// --- Duplicate-key (E11000) error handler ---
UserSchema.post('save', function (error, doc, next) {
  if (error.name === 'MongoServerError' && error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || 'field';
    next(new Error(`A user with this ${field} already exists.`));
  } else {
    next(error);
  }
});

UserSchema.pre('save', async function (next) {
  if (this.isNew && this.role === 'referral_partner' && !this.referral_code) {
    let uniqueCode = '';
    let isUnique = false;
    while (!isUnique) {
      uniqueCode = generateReferralCode();
      const existingUser = await this.constructor.findOne({ referral_code: uniqueCode });
      if (!existingUser) {
        isUnique = true;
      }
    }
    this.referral_code = uniqueCode;
  }
  next();
});

module.exports = mongoose.model('User', UserSchema);
