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
        enum: ['Weekly', 'Daily'],
        required: true
    },
    booking_name: {
        type: String,
        enum: ['Individual', 'Team'],
        required: true
    },
    booking_start_date: {
        type: String, 
        required: true
    },
    booking_end_date: {
        type: String, 
        required: true
    },
    booking_start_time: {
        type: String, 
        required: true
    },
    booking_end_time: {
        type: String, 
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

bookingSchema.pre('save', function(next) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(this.booking_start_date) || !dateRegex.test(this.booking_end_date)) {
        return next(new Error('Dates must be in YYYY-MM-DD format'));
    }

    const startDate = new Date(this.booking_start_date);
    const endDate = new Date(this.booking_end_date);

    const diffDays = (endDate - startDate) / (1000 * 60 * 60 * 24) + 1;

    if (this.booking_type === 'Weekly' && diffDays !== 7) {
        return next(new Error('Weekly booking must have exactly 7 days range'));
    }
    if (this.booking_type === 'Daily' && diffDays >= 7) {
        return next(new Error('Daily booking must have less than 7 days range'));
    }

    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(this.booking_start_time) || !timeRegex.test(this.booking_end_time)) {
        return next(new Error('Time must be in HH:MM format'));
    }

    const startTime = new Date(`2000-01-01T${this.booking_start_time}`);
    const endTime = new Date(`2000-01-01T${this.booking_end_time}`);
    if (endTime <= startTime) {
        return next(new Error('booking_end_time must be after booking_start_time'));
    }

    next();
});
const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;