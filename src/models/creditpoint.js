/**
 * @swagger
 * components:
 *   schemas:
 *     CreditPoint:
 *       type: object
 *       required:
 *         - userId
 *         - points
 *         - amount
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the credit point entry
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user who owns these credit points
 *           example: 60d0fe4f5311236168a109c1
 *         bookingId:
 *           type: string
 *           description: ID of the booking associated with these credit points (if any)
 *           example: 60d0fe4f5311236168a109c2
 *         points:
 *           type: number
 *           description: Number of credit points earned or redeemed
 *           example: 100
 *         redeemedPoints:
 *           type: number
 *           description: Number of points already redeemed from this entry
 *           example: 0
 *         amount:
 *           type: number
 *           description: Monetary value associated with these credit points
 *           example: 1000
 *         status:
 *           type: string
 *           enum: [ACTIVE, INACTIVE, REDEEMED, EXPIRED]
 *           description: Current status of the credit points
 *           example: ACTIVE
 *         redemptions:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               bookingId: { type: string, description: "ID of the booking where points were redeemed", example: "60d0fe4f5311236168a109c3" }
 *               points: { type: number, description: "Points redeemed in this transaction", example: 50 }
 *               amount: { type: number, description: "Monetary value redeemed in this transaction", example: 500 }
 *               redeemedAt: { type: string, format: "date-time", description: "Timestamp of redemption", example: "2025-12-01T10:30:00.000Z" }
 *           description: History of redemptions for these credit points
 *         expiryDate:
 *           type: string
 *           format: date-time
 *           description: Date when these credit points expire
 *           example: 2026-12-01T10:00:00.000Z
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the credit point entry was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the credit point entry was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const creditPointSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: false,
    },
    points: {
      type: Number,
      required: true,
      default: 0,
    },
    redeemedPoints: {
      type: Number,
      default: 0,
    },
    amount: {
      type: Number,
      required: true,
      default: 0,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'REDEEMED', 'EXPIRED'],
      default: 'ACTIVE',
      index: true,
    },
    redemptions: [
      {
        bookingId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Booking',
          required: true,
        },
        points: {
          type: Number,
          required: true,
        },
        amount: {
          type: Number,
          required: true,
        },
        redeemedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    expiryDate: {
      type: Date,
      required: false,
      index: true,
      default: () => new Date(new Date().setDate(new Date().getDate() + 7)),
    },
    expiryWarningSent: {
      type: Boolean,
      default: false,
      index: true,
    },
    source: { type: String },
    sourceId: { type: mongoose.Schema.Types.ObjectId },
    onModel: { type: String },
    remarks: { type: String },
  },
  {
    timestamps: true,
  },
);

creditPointSchema.index({ userId: 1, status: 1 });

creditPointSchema.post('save', function (doc) {
  try {
    const { agenda } = require('../agenda/agendaManager');
    if (!agenda) return;

    if (doc.status === 'ACTIVE' && doc.points > 0 && doc.expiryDate) {
      agenda.cancel({
        name: { $in: ['send_credit_expiry_warning', 'expire_credit_points'] },
        'data.creditId': doc._id
      }).then(() => {
        const now = new Date();
        const oneDayBefore = new Date(doc.expiryDate.getTime() - 24 * 60 * 60 * 1000);
        
        if (oneDayBefore > now && !doc.expiryWarningSent) {
          agenda.schedule(oneDayBefore, 'send_credit_expiry_warning', { creditId: doc._id });
        }
        if (doc.expiryDate > now) {
          agenda.schedule(doc.expiryDate, 'expire_credit_points', { creditId: doc._id });
        }
      }).catch(err => {
        console.error('[CreditPoint] Failed to cancel existing expiry jobs:', err);
      });
    } else if (doc.status !== 'ACTIVE' || doc.points <= 0) {
      agenda.cancel({
        name: { $in: ['send_credit_expiry_warning', 'expire_credit_points'] },
        'data.creditId': doc._id
      }).catch(err => {
        console.error('[CreditPoint] Failed to cancel expiry jobs:', err);
      });
    }
  } catch (err) {
    console.error('[CreditPoint] Error in post save hook for agenda:', err);
  }
});

// For insertMany (CreditPoint.create([...])) which triggers insertMany, not save individually in some older mongoose versions, but actually `create` triggers `save` hooks. However, `insertMany` does not. BookingFinalization uses CreditPoint.create([...]) which actually wraps insertMany or save depending on whether it's an array.
// In Mongoose, `Model.create()` with an array calls `save()` on each document. So `post('save')` will trigger.

module.exports = mongoose.model('CreditPoint', creditPointSchema);
