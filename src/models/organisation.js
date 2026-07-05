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
