const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  transactionId: {
    type: String,
    required: true,
    unique: true
  },
  referralPartnerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ReferralPartner',
    required: true
  },
  walletId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Wallet',
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  transactionType: {
    type: String,
    enum: ['Credit', 'Debit'],
    required: true
  },
  description: {
    type: String,
    required: false
  },
  status: {
    type: String,
    enum: ['Pending', 'Completed', 'Failed'],
    default:'pending'
  },
  referenceId: {
    type: String,
    required: false // Optional for cases where no payment gateway link is involved
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = Transaction;
