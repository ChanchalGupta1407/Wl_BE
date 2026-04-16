/**
 * @swagger
 * components:
 *   schemas:
 *     Referral:
 *       type: object
 *       required:
 *         - referrer
 *         - referredEntity
 *         - referralCodeUsed
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the referral
 *           example: 60d0fe4f5311236168a109c0
 *         referrer:
 *           type: string
 *           description: ID of the user who made the referral
 *           example: 60d0fe4f5311236168a109c1
 *         referredEntity:
 *           type: string
 *           description: ID of the entity that was referred
 *           example: 60d0fe4f5311236168a109c2
 *         referralCodeUsed:
 *           type: string
 *           description: The referral code used
 *           example: REF123
 *         status:
 *           type: string
 *           enum: [Pending, Approved, Rejected, Paid]
 *           description: Current status of the referral
 *           example: Pending
 *         earnings:
 *           type: number
 *           description: Earnings generated from this referral
 *           example: 100
 *         payoutStatus:
 *           type: string
 *           enum: [Pending, Paid]
 *           description: Status of the payout for this referral
 *           example: Pending
 *         referredAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the referral was made
 *           example: 2025-12-01T10:00:00.000Z
 */
const mongoose = require('mongoose');

const referralSchema = new mongoose.Schema({
  referrer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  referredEntity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Entity',
    required: true,
  },
  referralCodeUsed: {
    type: String,
    required: true,
    trim: true,
  },
  status: {
    type: String,
    enum: ['Pending', 'Approved', 'Rejected', 'Paid'],
    default: 'Pending',
  },
  earnings: {
    type: Number,
    default: 0,
  },
  onboardingCharge: {
    type: Number,
    default: 0,
  },
  payoutStatus: {
    type: String,
    enum: ['Pending', 'Paid'],
    default: 'Pending',
  },
  referredAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Referral', referralSchema);
