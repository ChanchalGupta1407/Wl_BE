const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    reservationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Reservation',
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    status: {
        type: String,
        enum: ["PENDING", "ACCEPTED", "REJECTED"],
        default: "PENDING",
    },
    message: {
        type: String,
        required: true
    }
},{timestamps: true})

const Notification = mongoose.model('Notification', notificationSchema);
module.exports = Notification;