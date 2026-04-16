const mongoose = require('mongoose');

const paymentMethodSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    cardType: {
      type: String,
      enum: ['Visa', 'Mastercard', 'Amex', 'Discover', 'Other'],
      required: true,
    },
    last4: {
      type: String,
      required: true,
      minlength: 4,
      maxlength: 4,
    },
    expirationMonth: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
    },
    expirationYear: {
      type: Number,
      required: true,
      min: new Date().getFullYear(), // Ensure year is not in the past
    },
    cardholderName: {
      type: String,
      required: true,
      trim: true,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

// Ensure only one default payment method per user
paymentMethodSchema.index(
  { user: 1, isDefault: 1 },
  { unique: true, partialFilterExpression: { isDefault: true } },
);

module.exports = mongoose.model('PaymentMethod', paymentMethodSchema);
