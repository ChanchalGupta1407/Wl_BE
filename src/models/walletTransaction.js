/**
 * @swagger
 * components:
 *   schemas:
 *     WalletTransaction:
 *       type: object
 *       required:
 *         - professionalId
 *         - entityId
 *         - amount
 *         - type
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the wallet transaction
 *           example: 60d0fe4f5311236168a109c0
 *         professionalId:
 *           type: string
 *           description: ID of the professional (user) associated with this transaction
 *           example: 60d0fe4f5311236168a109c1
 *         entityId:
 *           type: string
 *           description: ID of the entity associated with this transaction
 *           example: 60d0fe4f5311236168a109c2
 *         amount:
 *           type: number
 *           description: The amount of the transaction in the smallest currency unit (e.g., paise)
 *           example: 50000
 *         type:
 *           type: string
 *           enum: [purchase, cashout-request, cashout-complete, cashout-reject]
 *           description: The type of wallet transaction
 *           example: purchase
 *         status:
 *           type: string
 *           enum: [pending, completed, failed, rejected]
 *           description: The status of the wallet transaction
 *           example: completed
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the wallet transaction was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the wallet transaction was last updated
 *           example: 2025-12-01T10:30:00.000Z
 */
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
