const { Booking, Accepted, Rejected } = require('../constants');
const { createAndQueueNotification } = require('../services/notificationService'); // Import the new service
const logger = require('../utils/logger'); // Import the logger

async function createBookingNotification(customerId, entityOwnerId, bookingId) {
  await createAndQueueNotification(
    customerId,
    Booking,
    'booking_created_customer',
    {},
    'Booking Confirmation',
    'Your booking has been created.',
    { bookingId: bookingId.toString() },
    bookingId,
  );

  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_created_owner',
    {},
    'New Booking',
    'You have a new booking.',
    { bookingId: bookingId.toString(), customerId: customerId.toString() },
    bookingId
  );
}

async function notifyBookingStatusChange(customerId, entityOwnerId, bookingId, newStatus) {
  let fcmTitleCustomer = 'Booking Status Update';
  let fcmTitleOwner = 'Booking Status Update';

  await createAndQueueNotification(
    customerId,
    Booking,
    'booking_status_customer',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleCustomer,
    `Your booking has been ${newStatus.toLowerCase()}.`,
    { bookingId: bookingId.toString(), newStatus: newStatus },
    bookingId
  );

  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_status_owner',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleOwner,
    `A booking has been ${newStatus.toLowerCase()} by the customer.`,
    { bookingId: bookingId.toString(), newStatus: newStatus, customerId: customerId.toString() },
    bookingId
  );
}

module.exports = {
  createBookingNotification,
  notifyBookingStatusChange,
};
