require('dotenv').config();
const admin = require('firebase-admin');
const User = require('../models/user');
const { Booking, Accepted, Rejected } = require('../constants');
const { createAndQueueNotification } = require('../services/notificationService');
const logger = require('../utils/logger'); // Import the logger
const { sendNotificationDirectly } = require('../utils/queue'); // Import sendNotificationDirectly
const Notification = require('../models/notification'); // Import Notification model
const { sendEmail } = require('../helper/emailService');
const { getWifiCredentials } = require('../services/wifiService');
// notification function
const sendNotification = async (userId, fcmToken, title, body, data = {}) => {
  // Added userId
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
        JSON.stringify(error, Object.getOwnPropertyNames(error)), // Log the full error object
      );

      // Check for specific Firebase errors indicating an invalid token
      if (
        error.code === 'messaging/invalid-registration-token' ||
        error.code === 'messaging/registration-token-not-registered' ||
        error.code === 'messaging/unregistered'
      ) {
        logger.warn(
          `Invalid FCM token detected for user ${userId} (${fcmToken}). Setting user's fcmToken to null.`,
        );
        // Update user's fcmToken to null in the database
        await User.findByIdAndUpdate(userId, { fcmToken: null });
      }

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
      await sendNotification(prof._id, prof.fcmToken, title, body, {
        // Added prof._id
        msg: `Hi ${prof.name}, a new offer has been posted: ${title}`,
      });
    }
  } catch (err) {
    console.error(err.message);
  }
};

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
    // Create a notification document first
    const newNotification = new Notification({
      recipient: userId,
      type: type,
      message: fcmBody, // Using fcmBody as a general message for now
      templateName: templateName,
      templateData: templateData,
      fcm: {
        title: fcmTitle,
        body: fcmBody,
        data: fcmData,
      },
      // email fields can be added here if needed
    });
    await newNotification.save();

    await sendNotificationDirectly({
      notificationId: newNotification._id,
      userId: userId,
      type: type,
      message: fcmBody, // This will be the message for socket.io
      fcmTitle: fcmTitle,
      fcmBody: fcmBody,
      fcmData: fcmData,
      // emailSubject, emailTemplateName, emailTemplateData can be passed if needed
    });
  } catch (error) {
    logger.error('Error in sendGeneralNotification:', error);
  }
}

module.exports = {
  sendNotification,
  notifyProfessionals,
  createBookingNotification,
  notifyBookingStatusChange,
  sendGeneralNotification,
  sendBookingReminder,
};

async function sendBookingReminder(booking) {
  try {
    const user = booking.user_id;
    const entity = booking.entity_id;
    const bookingTimeFormatted = new Date(
      `1970-01-01T${booking.booking_start_time}:00`,
    ).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const bookingDateFormatted = new Date(booking.booking_start_date).toLocaleDateString('en-GB');

    const entityName = entity?.business_name || entity?.name || 'WorkLeisure';

    await createAndQueueNotification(
      user?._id || user,
      'BOOKING_REMINDER',
      'booking_reminder',
      { entityName },
      'Booking Reminder',
      `Your booking at ${entityName} starts in 15 minutes.`,
      { bookingId: booking._id.toString() },
      booking._id,
    );

    try {
      const wifi = await getWifiCredentials(entity._id);

      const lat = entity?.location?.coordinates?.[1];
      const lng = entity?.location?.coordinates?.[0];

      let googleMapLink = null;

      if (lat !== undefined && lng !== undefined) {
        googleMapLink = `https://www.google.com/maps?q=${lat},${lng}`;
      }

      if (user?.email && wifi?.ssid && wifi?.password) {
        await sendEmail(
          user.email,
          `Reminder: Your booking at ${entityName} starts soon`,
          'bookingReminderWifi',
          {
            name: user.name,
            entityName,
            bookingTimeFormatted,
            bookingDateFormatted,
            wifiSSID: wifi.ssid,
            wifiPassword: wifi.password,
            googleMapLink,
          },
        );
      }
    } catch (wifiErr) {
      console.error('WiFi reminder email failed:', wifiErr);
    }
  } catch (error) {
    console.error('Reminder notification error:', error);
    throw error;
  }
}
