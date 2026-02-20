/**
 * @swagger
 * components:
 *   schemas:
 *     Booking:
 *       type: object
 *       required:
 *         - user_id
 *         - entity_id
 *         - booking_type
 *         - booking_name
 *         - durationType
 *         - booking_start_date
 *         - booking_end_date
 *         - booking_start_time
 *         - booking_end_time
 *         - table_no
 *         - no_of_guests
 *         - total_price
 *         - payment_id
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the booking
 *           example: 60d0fe4f5311236168a109c0
 *         user_id:
 *           type: string
 *           description: ID of the user who made the booking
 *           example: 60d0fe4f5311236168a109c1
 *         entity_id:
 *           type: string
 *           description: ID of the entity (restaurant/venue) for which the booking is made
 *           example: 60d0fe4f5311236168a109c2
 *         booking_type:
 *           type: string
 *           enum: [Weekly, Day]
 *           description: Type of booking (e.g., Weekly, Day)
 *           example: Day
 *         booking_name:
 *           type: string
 *           enum: [Individual, Team]
 *           description: Name/category of the booking (e.g., Individual, Team)
 *           example: Individual
 *         durationType:
 *           type: string
 *           enum: [hourly, daily, monthly]
 *           description: Duration type of the booking
 *           example: hourly
 *         booking_start_date:
 *           type: string
 *           format: date
 *           description: Start date of the booking
 *           example: 2025-12-01
 *         booking_end_date:
 *           type: string
 *           format: date
 *           description: End date of the booking
 *           example: 2025-12-01
 *         booking_start_time:
 *           type: string
 *           description: Start time of the booking (HH:MM format)
 *           example: "10:00"
 *         booking_end_time:
 *           type: string
 *           description: End time of the booking (HH:MM format)
 *           example: "12:00"
 *         table_no:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of table IDs booked
 *           example: ["60d0fe4f5311236168a109c3"]
 *         no_of_guests:
 *           type: number
 *           description: Number of guests for the booking
 *           example: 2
 *         booking_status:
 *           type: string
 *           enum: [PENDING, ACCEPTED, CONFIRMED, COMPLETED, CANCELLED]
 *           description: Current status of the booking
 *           example: PENDING
 *         booking_purpose:
 *           type: string
 *           description: Purpose of the booking
 *           example: Business Meeting
 *         extended_hours:
 *           type: number
 *           description: Number of extended hours for the booking
 *           example: 1
 *         extra_price:
 *           type: number
 *           description: Extra price charged for extended hours or other services
 *           example: 50
 *         original_amount:
 *           type: number
 *           description: Original amount of the booking before discounts/redemptions
 *           example: 200
 *         total_price:
 *           type: number
 *           description: Final total price of the booking
 *           example: 150
 *         points_redeemed:
 *           type: number
 *           description: Number of credit points redeemed for this booking
 *           example: 50
 *         points_earned:
 *           type: number
 *           description: Number of credit points earned from this booking
 *           example: 10
 *         redeemPointsValue:
 *           type: number
 *           description: Monetary value of redeemed points
 *           example: 50
 *         payment_status:
 *           type: string
 *           enum: [PAID, paid_with_credits]
 *           description: Status of the payment for the booking
 *           example: PAID
 *         payment_id:
 *           type: string
 *           description: ID of the payment transaction
 *           example: "pay_abcdef123456"
 *         transactionId:
 *           type: string
 *           description: ID of the associated payment transaction record
 *           example: 60d0fe4f5311236168a109c4
 *         status:
 *           type: string
 *           enum: [confirmed]
 *           description: Confirmation status
 *           example: confirmed
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the booking was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the booking was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    entity_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },
    booking_type: {
      type: String,
      enum: ['Weekly', 'Day', 'Monthly'],
      required: true,
    },
    booking_name: {
      type: String,
      enum: ['Individual', 'Team'],
      required: true,
    },
    durationType: {
      type: String,
      enum: ['hourly', 'daily', 'monthly'],
      required: true,
    },

    booking_start_date: {
      type: Date,
      required: true,
    },
    booking_end_date: {
      type: Date,
      required: true,
    },
    booking_start_time: {
      type: String,
      required: true,
    },
    booking_end_time: {
      type: String,
      required: true,
    },
    booking_start_minutes: {
      type: Number,
      required: true,
    },
    booking_end_minutes: {
      type: Number,
      required: true,
    },

    table_no: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Table',
        required: true,
      },
    ],
    no_of_guests: {
      type: Number,
      required: true,
      min: 1,
    },
    booking_status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
      default: 'CONFIRMED',
    },
    booking_purpose: {
      type: String,
      required: false,
    },
    extended_hours: {
      type: Number,
      required: false,
    },
    extra_price: {
      type: Number,
      default: 0,
    },
    original_amount: {
      type: Number,
      required: false,
    },
    total_price: {
      type: Number,
      required: true,
    },
    points_redeemed: {
      type: Number,
      default: 0,
    },
    points_earned: {
      type: Number,
      default: 0,
    },
    redeemPointsValue: {
      type: Number,
      default: 0,
    },

    // Promo code tracking
    promo_code_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PromoCode',
      required: false,
    },
    promo_code: {
      type: String,
      required: false,
    },
    promo_discount_amount: {
      type: Number,
      default: 0,
    },

    payment_status: {
      type: String,
      enum: ['PAID', 'paid_with_credits', 'waiver_by_promo'],
    },
    payment_id: {
      type: String,
      required: true,
    },
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentTransaction',
      required: false,
    },
    status: {
      type: String,
      enum: ['confirmed'],
    },
    isReminderSent: {
      type: Boolean,
      default: false,
    },

    // Refund tracking
    refund_amount: {
      type: Number,
      default: 0,
    },
    refund_type: {
      type: String,
      enum: ['payment_method', 'credits', 'none'],
      default: 'none',
    },
    refund_percentage: {
      type: Number,
      default: 0,
    },
    refund_status: {
      type: String,
      enum: ['none', 'pending', 'processed', 'failed'],
      default: 'none',
    },
    refund_id: {
      type: String,
      required: false,
    },
    cancelled_at: {
      type: Date,
      required: false,
    },
  },
  { timestamps: true },
);

// Indexes to help queries
bookingSchema.index({ entity_id: 1, booking_start_date: 1 });
bookingSchema.index({ user_id: 1, booking_start_date: 1 });
bookingSchema.index({ booking_status: 1 });

// Validate fields before save
bookingSchema.pre('save', function (next) {
  try {
    if (!(this.booking_start_date instanceof Date) || !(this.booking_end_date instanceof Date)) {
      return next(new Error('Start date and end date must be valid Date objects'));
    }

    // Allow same date: end date must be equal or after start date
    if (this.booking_end_date < this.booking_start_date)
      return next(new Error('booking_end_date must be the same as or after booking_start_date'));

    // Calculate inclusive day count based on dates only, ignoring time for day count
    const startDay = new Date(
      Date.UTC(
        this.booking_start_date.getUTCFullYear(),
        this.booking_start_date.getUTCMonth(),
        this.booking_start_date.getUTCDate(),
      ),
    );
    const endDay = new Date(
      Date.UTC(
        this.booking_end_date.getUTCFullYear(),
        this.booking_end_date.getUTCMonth(),
        this.booking_end_date.getUTCDate(),
      ),
    );
    const diffMs = endDay.getTime() - startDay.getTime();
    const diffDays = Math.round(diffMs / (24 * 60 * 60 * 1000)) + 1;

    if (this.booking_type === 'Weekly' && diffDays !== 7) {
      return next(new Error('Weekly booking must have exactly 7 days range'));
    }
    if (this.booking_type === 'Day' && diffDays >= 7) {
      return next(new Error('Day booking must be less than 7 days range'));
    }
    if (this.booking_type === 'Monthly' && (diffDays < 28 || diffDays > 31)) {
      return next(new Error('Monthly booking must be between 28 and 31 days range'));
    }

    next();
  } catch (err) {
    next(err);
  }
});

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;
