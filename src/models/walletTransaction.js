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
      required: false,
    },
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: false,
    },
    lockedUntil: {
      type: Date,
      default: null,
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
      // 'reversal' is a debit: the entity payout being clawed back after the customer was
      // refunded. `amount` stays positive (schema enforces min 0) — the type carries the
      // direction. Reporting aggregations that sum money must exclude or negate it.
      enum: ['purchase', 'cashout-request', 'cashout-complete', 'cashout-reject', 'reversal', 'event_ticket'],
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

    // --- Commission Audit ---
    // Links this entity credit to the platform's revenue ledger entry.
    platformRevenueTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PlatformRevenueTransaction',
      default: null,
    },
    // The specific commission rule that was applied when this credit was calculated.
    commissionRuleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommissionRule',
      default: null,
    },

    // --- Reversal ---
    // On a type:'reversal' row, the original type:'purchase' row being clawed back.
    reversalOfTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletTransaction',
      default: null,
    },
    // Portion of the clawback the wallet could not fund because the entity had already
    // cashed out. This is money the platform is owed — surfaced in the admin revenue view.
    shortfallAmount: {
      type: Number, // paise
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: '{VALUE} is not an integer. shortfallAmount must be an integer (in paise).',
      },
    },
  },
  { timestamps: true },
);

// Indexes for wallet transaction queries
walletTransactionSchema.index({ entityId: 1, type: 1, status: 1 });
walletTransactionSchema.index({ professionalId: 1, createdAt: -1 });

const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);

module.exports = WalletTransaction;
