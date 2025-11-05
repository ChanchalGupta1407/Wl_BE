const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema(
  {
    professionalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },
    amount: {
      type: Number, // Storing in smallest currency unit (paise)
      required: true,
      min: 0, // Ensure non-negative amount
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} is not an integer. amount must be an integer (in paise).',
      },
    },
    type: {
      type: String,
      enum: ['purchase', 'cashout-request', 'cashout-complete', 'cashout-reject'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'rejected'],
      default: 'pending',
    },
  },
  { timestamps: true },
);

const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);

module.exports = WalletTransaction;
