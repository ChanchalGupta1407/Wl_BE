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
 *           enum: [PAID, paid_with_credits, waiver_by_promo, waiver_by_subscription]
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

    // ─── PRIMARY: Two unified timestamps (source of truth) ───
    starts_at: {
      type: Date,
    },
    ends_at: {
      type: Date,
    },

    // ─── LEGACY: Auto-populated from starts_at/ends_at for backward compat ───
    booking_start_date: {
      type: Date,
    },
    booking_end_date: {
      type: Date,
    },
    booking_start_time: {
      type: String,
    },
    booking_end_time: {
      type: String,
    },
    booking_start_minutes: {
      type: Number,
    },
    booking_end_minutes: {
      type: Number,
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
      enum: ['PAID', 'paid_with_credits', 'waiver_by_promo', 'waiver_by_subscription'],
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
    // NOTE: Redundant `status` field removed (audit fix). Use `booking_status` instead.
    isReminderSent: {
      type: Boolean,
      default: false,
    },
    isEndReminderSent: {
      type: Boolean,
      default: false,
    },
    isConfirmationSent: {
      type: Boolean,
      default: false,
    },
    reminderRetryCount: {
      type: Number,
      default: 0,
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
    // Subscription quota hours consumed by this booking (for reversal on cancel)
    subscription_hours_used: {
      type: Number,
      default: 0,
    },
    // Indicates if the venue requires mandatory food order and the user's plan didn't waive it
    requires_food_order: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

// ─── Virtual: duration in hours ───
bookingSchema.virtual('duration_hours').get(function () {
  if (!this.starts_at || !this.ends_at) return 0;
  return (this.ends_at - this.starts_at) / (1000 * 60 * 60);
});

// ─── Indexes (new fields) ───
bookingSchema.index({ entity_id: 1, starts_at: 1 });
bookingSchema.index({ user_id: 1, starts_at: 1 });
bookingSchema.index({ starts_at: 1, ends_at: 1 });
bookingSchema.index({ booking_status: 1 });

// Compound index for overlap check (Entity + Status + Time)
bookingSchema.index({ entity_id: 1, booking_status: 1, starts_at: 1, ends_at: 1 });

// ─── Helper: pad number to 2-digit string ───
const pad2 = (n) => String(n).padStart(2, '0');

// ─── Pre-save: Bi-directional sync between starts_at/ends_at ↔ legacy fields ───
bookingSchema.pre('save', function (next) {
  try {
    // Direction 1: starts_at/ends_at → legacy fields
    if (this.starts_at instanceof Date && this.ends_at instanceof Date) {
      // Derive legacy date fields (UTC midnight of the date portion)
      this.booking_start_date = new Date(
        Date.UTC(
          this.starts_at.getUTCFullYear(),
          this.starts_at.getUTCMonth(),
          this.starts_at.getUTCDate(),
        ),
      );
      this.booking_end_date = new Date(
        Date.UTC(
          this.ends_at.getUTCFullYear(),
          this.ends_at.getUTCMonth(),
          this.ends_at.getUTCDate(),
        ),
      );

      // Derive legacy time strings (HH:MM in UTC)
      this.booking_start_time = `${pad2(this.starts_at.getUTCHours())}:${pad2(this.starts_at.getUTCMinutes())}`;
      this.booking_end_time = `${pad2(this.ends_at.getUTCHours())}:${pad2(this.ends_at.getUTCMinutes())}`;

      // Derive legacy minutes
      this.booking_start_minutes =
        this.starts_at.getUTCHours() * 60 + this.starts_at.getUTCMinutes();
      let endMin = this.ends_at.getUTCHours() * 60 + this.ends_at.getUTCMinutes();
      // Handle overnight: if end date is after start date, add 24h worth of minutes
      if (
        this.booking_end_date.getTime() > this.booking_start_date.getTime() &&
        this.booking_type === 'Day'
      ) {
        endMin += 24 * 60;
      }
      this.booking_end_minutes = endMin;
    }
    // Direction 2: legacy fields → starts_at/ends_at (for migration / old callers)
    else if (
      this.booking_start_date instanceof Date &&
      this.booking_start_time &&
      this.booking_end_time
    ) {
      const startDate = new Date(
        Date.UTC(
          this.booking_start_date.getUTCFullYear(),
          this.booking_start_date.getUTCMonth(),
          this.booking_start_date.getUTCDate(),
        ),
      );
      const endDate =
        this.booking_end_date instanceof Date
          ? new Date(
              Date.UTC(
                this.booking_end_date.getUTCFullYear(),
                this.booking_end_date.getUTCMonth(),
                this.booking_end_date.getUTCDate(),
              ),
            )
          : startDate;

      const [sh, sm] = this.booking_start_time.split(':').map(Number);
      const [eh, em] = this.booking_end_time.split(':').map(Number);

      this.starts_at = new Date(startDate.getTime() + (sh * 60 + sm) * 60000);
      this.ends_at = new Date(endDate.getTime() + (eh * 60 + em) * 60000);

      // Ensure legacy minutes are populated
      if (this.booking_start_minutes == null) {
        this.booking_start_minutes = sh * 60 + sm;
      }
      if (this.booking_end_minutes == null) {
        let endMinutes = eh * 60 + em;
        if (endMinutes <= this.booking_start_minutes && this.booking_type === 'Day') {
          endMinutes += 24 * 60;
        }
        this.booking_end_minutes = endMinutes;
      }
    }

    // ─── Validation using starts_at/ends_at ───
    if (!(this.starts_at instanceof Date) || !(this.ends_at instanceof Date)) {
      return next(new Error('starts_at and ends_at must be valid Date objects'));
    }

    if (this.ends_at <= this.starts_at) {
      return next(new Error('ends_at must be after starts_at'));
    }

    // Day-range validation based on date portions
    const startDay = new Date(
      Date.UTC(
        this.starts_at.getUTCFullYear(),
        this.starts_at.getUTCMonth(),
        this.starts_at.getUTCDate(),
      ),
    );
    const endDay = new Date(
      Date.UTC(
        this.ends_at.getUTCFullYear(),
        this.ends_at.getUTCMonth(),
        this.ends_at.getUTCDate(),
      ),
    );
    const diffDays = Math.round((endDay - startDay) / (24 * 60 * 60 * 1000)) + 1;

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
