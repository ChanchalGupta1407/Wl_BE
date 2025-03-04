const { Reservation, Accepted, Rejected } = require("../constants");
const Notification = require("../models/notification");
dotenv = require('dotenv');
dotenv.config();

async function createBookingNotification(customerId, entityOwnerId, bookingId) {
    let notification = new Notification({
        userId: customerId,
        reservationId: bookingId,
        type: Reservation,
        message: 'Congratulations! Your booking has been created successfully.',
    });
    await notification.save();

    notification = new Notification({
        userId: entityOwnerId,
        reservationId: bookingId,
        type: Reservation,
        message: 'You have a new booking.',
        customerId: customerId,
    });

    return await notification.save();
}

async function notifyBookingStatusChange(customerId, entityOwnerId, bookingId, newStatus) {
    let statusMessageCustomer = '';
    let statusMessageOwner = '';
    
    if (newStatus === Accepted) {
        statusMessageCustomer = 'Your booking has been accepted.';
        statusMessageOwner = 'You have accepted a booking.';
    } else if (newStatus === Rejected) {
        statusMessageCustomer = 'Your booking has been rejected.';
        statusMessageOwner = 'You have rejected a booking.';
    } else {
        statusMessageCustomer = 'Your booking status has been updated.';
        statusMessageOwner = 'A booking status has been updated.';
    }

    let notification = new Notification({
        userId: customerId,
        reservationId: bookingId,
        type: Reservation,
        message: statusMessageCustomer,
    });
    await notification.save();

    notification = new Notification({
        userId: entityOwnerId,
        reservationId: bookingId,
        type: Reservation,
        message: statusMessageOwner,
        customerId: customerId,
    });

    return await notification.save();
}

module.exports = {
    createBookingNotification,
    notifyBookingStatusChange,
};
