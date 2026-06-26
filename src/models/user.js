/**
 * @swagger
 * components:
 *   schemas:
 *     User:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - password
 *         - role
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the user
 *           example: 60d0fe4f5311236168a109c0
 *         name:
 *           type: string
 *           description: Name of the user
 *           example: John Doe
 *         email:
 *           type: string
 *           format: email
 *           description: Email of the user, must be unique
 *           example: john.doe@example.com
 *         password:
 *           type: string
 *           format: password
 *           description: Hashed password of the user
 *           example: "$2a$10$abcdefghijklmnopqrstuvwxy.abcdefghijklmnop"
 *         contact_no:
 *           type: string
 *           description: Contact number of the user, must be unique
 *           example: "+919876543210"
 *         address:
 *           type: string
 *           description: ID of the associated address
 *           example: 60d0fe4f5311236168a109c1
 *         profile_img:
 *           type: string
 *           description: URL to the user's profile image
 *           example: "https://example.com/profile.jpg"
 *         role:
 *           type: string
 *           enum: [entity_manager, admin, referral_partner, professional, organisation, employee, org_admin, archived_employee, manager]
 *           description: Role of the user
 *           example: professional
 *         entity_id:
 *           type: string
 *           description: ID of the associated entity if the user is an entity_manager or employee
 *           example: 60d0fe4f5311236168a109c2
 *         referral_code:
 *           type: string
 *           description: Referral code of the user
 *           example: "REF123"
 *         referredBy:
 *           type: string
 *           description: ID of the user who referred this user
 *           example: 60d0fe4f5311236168a109c3
 *         isNewUser:
 *           type: boolean
 *           description: Indicates if the user is new
 *           example: true
 *         refreshToken:
 *           type: string
 *           description: Refresh token for the user
 *           example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *         activeSubscription:
 *           type: string
 *           description: ID of the active subscription
 *           example: 60d0fe4f5311236168a109c4
 *         organisation:
 *           type: string
 *           description: ID of the associated organization if the user is an employee
 *           example: 60d0fe4f5311236168a109c5
 *         isBlocked:
 *           type: boolean
 *           description: Indicates if the user is blocked
 *           example: false
 *         otp:
 *           type: string
 *           description: One-Time Password
 *           example: "123456"
 *         otpExpiry:
 *           type: string
 *           format: date-time
 *           description: Expiry time of the OTP
 *           example: "2025-12-31T23:59:59.999Z"
 *         fcmToken:
 *           type: string
 *           description: Firebase Cloud Messaging token for push notifications
 *           example: "fcm_token_string"
 *         isVerified:
 *           type: boolean
 *           description: Indicates if the user's email/contact is verified
 *           example: true
 *         lastLogin:
 *           type: string
 *           format: date-time
 *           description: Last login timestamp
 *           example: "2025-12-31T23:59:59.999Z"
 *         designation:
 *           type: string
 *           description: User's designation
 *           example: Software Engineer
 *         employeeId:
 *           type: string
 *           description: Employee ID, unique within an organization
 *           example: "EMP001"
 *         dob:
 *           type: string
 *           format: date
 *           description: Date of birth
 *           example: "1990-01-01"
 *         workLocation:
 *           type: string
 *           description: ID of the user's work location address
 *           example: 60d0fe4f5311236168a109c6
 *         bio:
 *           type: string
 *           description: User's biography
 *           example: "Experienced developer with a passion for web technologies."
 *         monthlyCreditPoints:
 *           type: number
 *           description: Monthly credit points allocated to the user
 *           example: 500
 *         isDeleted:
 *           type: boolean
 *           description: Flag for soft deletion
 *           example: false
 *         notificationPreferences:
 *           type: object
 *           description: User's notification preferences
 *           properties:
 *             receivePushNotifications:
 *               type: boolean
 *               example: true
 *             receiveEmailNotifications:
 *               type: boolean
 *               example: true
 *             receiveSmsNotifications:
 *               type: boolean
 *               example: false
 *             preferredChannels:
 *               type: array
 *               items:
 *                 type: string
 *                 enum: [push, email, sms]
 *               example: [push, email]
 *             notificationTypes:
 *               type: object
 *               properties:
 *                 booking: { type: boolean, example: true }
 *                 promotional: { type: boolean, example: true }
 *                 general: { type: boolean, example: true }
 *                 invitation: { type: boolean, example: true }
 *         quietHours:
 *           type: object
 *           description: User's quiet hours for notifications
 *           properties:
 *             enabled:
 *               type: boolean
 *               example: false
 *             startTime:
 *               type: string
 *               example: "22:00"
 *             endTime:
 *               type: string
 *               example: "08:00"
 *       # example:
 *         # _id: 60d0fe4f5311236168a109c0
 *         # name: Jane Doe
 *         # email: jane.doe@example.com
 *         # password: "$2a$10$abcdefghijklmnopqrstuvwxy.abcdefghijklmnop"
 *         # contact_no: "+919988776655"
 *         # role: employee
 *         # isNewUser: false
 *         # isBlocked: false
 *         # isVerified: true
 *         # isDeleted: false
 */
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
