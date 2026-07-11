const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema(
  {
    professionalId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false, // Optional for cashout-request transactions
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
    pointsRedeemed: {
      type: Number,
      default: 0,
    },
    type: {
      type: String,
      enum: ['purchase', 'cashout-request', 'cashout-complete', 'cashout-reject'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'rejected', 'reversed'],
      default: 'pending',
    },
    orderId: {
      type: String,
      trim: true,
    },
    paymentId: {
      type: String,
      trim: true,
    },
    refundId: {
      type: String,
      trim: true,
    },
    payoutId: {
      type: String,
      trim: true,
    },
    failureReason: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true },
);

// Indexes for wallet transaction queries
walletTransactionSchema.index({ entityId: 1, type: 1, status: 1 });
walletTransactionSchema.index({ professionalId: 1, createdAt: -1 });

const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);

module.exports = WalletTransaction;
