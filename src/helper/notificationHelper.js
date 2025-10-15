require('dotenv').config();
const admin = require('firebase-admin');
const User = require('../models/user');
const { Booking, Accepted, Rejected } = require('../constants');
const { createAndQueueNotification } = require('../services/notificationService');
const logger = require('../utils/logger'); // Import the logger

// notification function
const sendNotification = async (fcmToken, title, body, data = {}) => {
  const MAX_RETRIES = 3;
  let attempts = 0;

  while (attempts < MAX_RETRIES) {
    try {
      const message = {
        token: fcmToken,
        notification: { title, body },
        data,
      };

      const response = await admin.messaging().send(message);
      logger.info(`FCM notification sent successfully to ${fcmToken} (attempt ${attempts + 1})`);
      return response; // Notification sent successfully, exit function
    } catch (error) {
      attempts++;
      logger.error(
        `Error sending FCM notification to ${fcmToken} (attempt ${attempts}/${MAX_RETRIES}):`,
        error,
      );
      if (attempts < MAX_RETRIES) {
        const delay = 1000 * Math.pow(2, attempts - 1); // Exponential backoff: 1s, 2s, 4s
        logger.info(`Retrying FCM notification to ${fcmToken} in ${delay / 1000} seconds...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  // If all retries fail, re-throw the last error
  throw new Error(`Failed to send FCM notification to ${fcmToken} after ${MAX_RETRIES} attempts.`);
};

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
    bookingId,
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
    bookingId,
  );

  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_status_owner',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleOwner,
    `A booking has been ${newStatus.toLowerCase()} by the customer.`,
    { bookingId: bookingId.toString(), newStatus: newStatus, customerId: customerId.toString() },
    bookingId,
  );
}

// notify all professionals about new offers
const notifyProfessionals = async (professionals, title, body) => {
  try {
    for (const prof of professionals) {
      await sendNotification(prof.fcmToken, title, body, {
        msg: `Hi ${prof.name}, a new offer has been posted: ${title}`,
      });
    }
  } catch (err) {
    console.error(err.message);
  }
};

// The createAndQueueNotification is no longer used directly here as the queueing system was removed.
// The direct sending logic is now handled by sendNotificationDirectly in utils/queue.js
/*
async function sendGeneralNotification(
  userId,
  type,
  templateName,
  templateData = {},
  fcmTitle,
  fcmBody,
  fcmData = {},
  userObject = null,
) {
  try {
    await createAndQueueNotification(
      userId,
      type,
      templateName,
      templateData,
      fcmTitle,
      fcmBody,
      fcmData,
    );
  } catch (error) {
    logger.error('Error in sendGeneralNotification:', error);
  }
}
*/

module.exports = {
  sendNotification,
  notifyProfessionals,
  createBookingNotification,
  notifyBookingStatusChange,
  // sendGeneralNotification, // Commented out as it relied on the removed queueing system
};
