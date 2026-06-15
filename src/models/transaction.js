/**
 * @swagger
 * components:
 *   schemas:
 *     Transaction:
 *       type: object
 *       required:
 *         - referral_partner_id
 *         - amount
 *         - transactionType
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the transaction
 *           example: 60d0fe4f5311236168a109c0
 *         referral_partner_id:
 *           type: string
 *           description: ID of the referral partner associated with this transaction
 *           example: 60d0fe4f5311236168a109c1
 *         amount:
 *           type: number
 *           description: The amount of the transaction
 *           example: 100.50
 *         transactionType:
 *           type: string
 *           enum: [Credit, Debit]
 *           description: The type of transaction (Credit or Debit)
 *           example: Credit
 *         description:
 *           type: string
 *           description: A brief description of the transaction
 *           example: Referral bonus payout
 *         status:
 *           type: string
 *           enum: [Pending, Completed, Failed]
 *           description: The status of the transaction
 *           example: Completed
 *         reference_id:
 *           type: string
 *           description: Optional reference ID for payment gateway or external system
 *           example: pay_xyz123abc
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the transaction was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the transaction was last updated
 *           example: 2025-12-01T10:30:00.000Z
 */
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
