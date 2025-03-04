const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    bookingId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Booking',
    },
    customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
    },
    type: {
        type: String,
        enum: ['BOOKING', 'PROFILE', 'GENERAL'],  
        required: true
    },
    read: {
        type: Boolean,
        default: false,
    },
    message: {
        type: String,
        required: true
    }
},{timestamps: true})

const Notification = mongoose.model('Notification', notificationSchema);
module.exports = Notification;