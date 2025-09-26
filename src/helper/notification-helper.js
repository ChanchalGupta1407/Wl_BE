const { Booking, Accepted, Rejected } = require("../constants");
const Notification = require("../models/notification");
const dotenv = require('dotenv');
dotenv.config();

async function createBookingNotification(customerId, entityOwnerId, bookingId) {
    let notification = new Notification({
        userId: customerId,
        bookingId: bookingId,
        type: Booking,
        message: 'Congratulations! Your booking has been created successfully.',
    });
    await notification.save();

    notification = new Notification({
        userId: entityOwnerId,
        bookingId: bookingId,
        type: Booking,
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
    } else if (newStatus === 'CANCELLED') {
        statusMessageCustomer = 'Your booking has been cancelled.';
        statusMessageOwner = 'A booking has been cancelled by the customer.';
    } else {
        statusMessageCustomer = 'Your booking status has been updated.';
        statusMessageOwner = 'A booking status has been updated.';
    }

    let notification = new Notification({
        userId: customerId,
        bookingId: bookingId,
        type: Booking,
        message: statusMessageCustomer,
    });
    await notification.save();

    notification = new Notification({
        userId: entityOwnerId,
        bookingId: bookingId,
        type: Booking,
        message: statusMessageOwner,
        customerId: customerId,
    });

    return await notification.save();
}

module.exports = {
    createBookingNotification,
    notifyBookingStatusChange,
};
