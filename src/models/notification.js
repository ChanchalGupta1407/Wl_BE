const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    reservationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Booking',
    },
    customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
    },
    type: {
        type: String,
        enum: ['RESERVATION', 'PROFILE', 'GENERAL'],  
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