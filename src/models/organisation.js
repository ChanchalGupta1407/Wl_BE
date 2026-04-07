/**
 * @swagger
 * components:
 *   schemas:
 *     Organisation:
 *       type: object
 *       required:
 *         - companyName
 *         - email
 *         - contact_no
 *         - owner
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the organisation
 *           example: 60d0fe4f5311236168a109c0
 *         companyName:
 *           type: string
 *           description: Name of the company/organisation
 *           example: Tech Solutions Inc.
 *         email:
 *           type: string
 *           format: email
 *           description: Contact email of the organisation
 *           example: contact@techsolutions.com
 *         contact_no:
 *           type: string
 *           description: Contact number of the organisation
 *           example: "+919876543210"
 *         companyType:
 *           type: string
 *           description: Type of company (e.g., IT, Hospitality)
 *           example: IT
 *         gstNumber:
 *           type: string
 *           description: GST (Goods and Services Tax) number of the company
 *           example: 22AAAAA0000A1Z5
 *         website:
 *           type: string
 *           format: url
 *           description: Company website URL
 *           example: https://www.techsolutions.com
 *         linkedin:
 *           type: string
 *           format: url
 *           description: LinkedIn profile URL
 *           example: https://www.linkedin.com/company/techsolutions
 *         instagram:
 *           type: string
 *           format: url
 *           description: Instagram profile URL
 *           example: https://www.instagram.com/techsolutions
 *         profileImage:
 *           type: string
 *           description: URL to the organisation's profile image
 *           example: https://example.com/org_profile.jpg
 *         address:
 *           type: string
 *           description: ID of the associated address
 *           example: 60d0fe4f5311236168a109c1
 *         owner:
 *           type: string
 *           description: ID of the User who owns this organisation
 *           example: 60d0fe4f5311236168a109c2
 *         activeSubscription:
 *           type: string
 *           description: ID of the active subscription
 *           example: 60d0fe4f5311236168a109c3
 *         sharedWalletBalance:
 *           type: number
 *           description: Shared wallet balance for the organisation (in smallest currency unit, e.g., paise)
 *           example: 500000
 *         employees:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of User IDs who are employees of this organisation
 *           example: ["60d0fe4f5311236168a109c4", "60d0fe4f5311236168a109c5"]
 *         status:
 *           type: string
 *           enum: [Pending, Verified, Rejected]
 *           description: Verification status of the organisation
 *           example: Pending
 *         isDeleted:
 *           type: boolean
 *           description: Flag for soft deletion
 *           example: false
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the organisation was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the organisation was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const organisationSchema = new mongoose.Schema(
  {
    companyName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
    },
    contact_no: {
      type: String,
      required: true,
      trim: true,
    },
    companyType: {
      type: String,
      default: null,
    },
    gstNumber: {
      type: String,
      default: null,
    },
    website: {
      type: String,
      default: null,
    },
    linkedin: {
      type: String,
      default: null,
    },
    instagram: {
      type: String,
      default: null,
    },
    profileImage: {
      type: String,
      default: '',
    },
    address: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Address',
      default: null,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    activeSubscription: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ActiveSubscription',
    },
    sharedWalletBalance: {
      type: Number, // Storing in smallest currency unit (paise)
      required: true,
      default: 0,
      min: 0, // Ensure non-negative balance
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} is not an integer. sharedWalletBalance must be an integer (in paise).',
      },
    },
    // Employees belonging to the organisation
    employees: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    status: {
      type: String,
      enum: ['Pending', 'Verified', 'Rejected'],
      default: 'Pending',
      index: true,
    },
    // ✅ Soft delete flag
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  { timestamps: true },
);

// --- Soft-delete query middleware ---
organisationSchema.pre(/^find/, function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});
organisationSchema.pre('countDocuments', function () {
  if (!this.getOptions()._includeDeleted) {
    this.where({ isDeleted: { $ne: true } });
  }
});

module.exports = mongoose.model('Organisation', organisationSchema);
