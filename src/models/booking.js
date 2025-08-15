const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
    user_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    entity_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Entity',
        required: true
    },
    booking_type: {
        type: String,
        enum: ['employee', 'individual', 'team'],
        required: true
    },
    booking_date: {
        type: String, // Changed from Date to String for YYYY-MM-DD format
        required: true
    },
    booking_start_time: {
        type: String, // HH:MM format
        required: true
    },
    booking_end_time: {
        type: String, // HH:MM format
        required: true
    },
    table_no: {
        type: [String], 
        required: true
    },
    no_of_guests: {
        type: Number,
        required: true,
        min: 1
    },
    booking_status: {
        type: String,
        enum: ['PENDING', 'ACCEPTED', 'REJECTED'],
        default: 'ACCEPTED'
    },
    booking_purpose: {
        type: String,
        required: true
    }
}, { timestamps: true });

// for better query perfromance
bookingSchema.index({ entity_id: 1, booking_date: 1 });
bookingSchema.index({ user_id: 1, booking_date: 1 });
bookingSchema.index({ booking_status: 1 });

// validating midellware date and time
bookingSchema.pre('save', function(next) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(this.booking_date)) {
        const err = new Error('booking_date must be in YYYY-MM-DD format');
        return next(err);
    }


    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(this.booking_start_time)) {
        const err = new Error('booking_start_time must be in HH:MM format');
        return next(err);
    }
    if (!timeRegex.test(this.booking_end_time)) {
        const err = new Error('booking_end_time must be in HH:MM format');
        return next(err);
    }

    // Validate that end time is after start time
    const start = new Date(`2000-01-01T${this.booking_start_time}`);
    const end = new Date(`2000-01-01T${this.booking_end_time}`);
    if (end <= start) {
        const err = new Error('booking_end_time must be after booking_start_time');
        return next(err);
    }

    next();
});

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;