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
    table_no: {
      type: [String],
      required: true,
    },
    no_of_guests: {
      type: Number,
      required: true,
      min: 1,
    },
    booking_status: {
      type: String,
      enum: ['ACCEPTED', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
      default: 'ACCEPTED',
    },
    booking_purpose: {
      type: String,
      required: true,
    },
    extended_hours: {
      type: Number,
      required: false,
    },
    extra_price: {
      type: Number,
      default: 0,
    },
    total_price: {
      type: Number,
      required: true,
    },
    payment_status: {
      type: String,
      enum: ['PAID', 'UNPAID'],
      default: 'UNPAID',
    },
    payment_id: {
      type: String,
      required: true,
    },
    shiftType: {
        type: String,
        enum: ['Morning', 'Afternoon', 'Evening', 'Night'],
    },
    breakDuration: {
        type: Number, // in minutes
        default: 0,
    },
    clockInTime: {
        type: Date,
    },
    clockOutTime: {
        type: Date,
    },
    attendanceStatus: {
        type: String,
        enum: ['On Time', 'Late', 'Absent', 'Present'],
        default: 'Present',
    },
    notes: {
        type: String,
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
    const dateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

    if (!(this.booking_start_date instanceof Date) || !(this.booking_end_date instanceof Date)) {
      return next(new Error('Start date and end date must be valid dates (YYYY-MM-DD)'));
    }

    const start = dateOnly(this.booking_start_date);
    const end = dateOnly(this.booking_end_date);
    if (end < start)
      return next(new Error('booking_end_date must be same or after booking_start_date'));

    // inclusive day count:
    const diffMs = end.getTime() - start.getTime();
    const diffDays = Math.round(diffMs / (24 * 60 * 60 * 1000)) + 1;

    if (this.booking_type === 'Weekly' && diffDays !== 7) {
      return next(new Error('Weekly booking must have exactly 7 days range'));
    }
    if (this.booking_type === 'Daily' && diffDays >= 7) {
      return next(new Error('Daily booking must be less than 7 days range'));
    }

    // Time validation HH:MM (00:00 - 23:59)
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(this.booking_start_time) || !timeRegex.test(this.booking_end_time)) {
      return next(new Error('Time must be in HH:MM format'));
    }

    // Ensure end time is after start time on same day
    const parseTime = (t) => {
      const [hh, mm] = t.split(':').map(Number);
      return hh * 60 + mm;
    };
    const startMin = parseTime(this.booking_start_time);
    const endMin = parseTime(this.booking_end_time);
    if (endMin <= startMin) {
      return next(new Error('booking_end_time must be after booking_start_time'));
    }

    next();
  } catch (err) {
    next(err);
  }
});

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;
