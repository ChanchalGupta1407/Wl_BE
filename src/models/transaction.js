const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    referral_partner_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ReferralPartner',
      required: true,
    },

    amount: {
      type: Number,
      required: true,
    },
    transactionType: {
      type: String,
      enum: ['Credit', 'Debit'],
      required: true,
    },
    description: {
      type: String,
      required: false,
    },
    status: {
      type: String,
      enum: ['Pending', 'Completed', 'Failed'],
      default: 'Pending',
    },
    reference_id: {
      type: String,
      required: false, // Optional for cases where no payment gateway link is involved
    },
  },
  { timestamps: true },
);

const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = Transaction;
