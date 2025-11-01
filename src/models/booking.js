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
      enum: ['Weekly', 'Daily'],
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
      enum: ['PENDING', 'ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
      default: 'PENDING',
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
    payment_status: {
      type: String,
      enum: ['PAID', 'paid_with_credits'],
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

    if (this.booking_end_date <= this.booking_start_date)
      return next(new Error('booking_end_date must be after booking_start_date'));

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
    if (this.booking_type === 'Daily' && diffDays >= 7) {
      return next(new Error('Daily booking must be less than 7 days range'));
    }

    next();
  } catch (err) {
    next(err);
  }
});

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;
