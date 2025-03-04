const { string } = require('@tensorflow/tfjs');
const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
    user_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
   entity_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Restaurant',
        required: true
   },
    booking_type: {
        type: String,
        enum: ['employee', 'individual', 'team'],
        required: true
    },
    booking_date: {
        type: Date,
        default: Date.now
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
        required: true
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

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;