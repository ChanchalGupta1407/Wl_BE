require('dotenv').config();
const admin = require('firebase-admin');
const User = require('../models/user');
const logger = require('../utils/logger');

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

module.exports = { sendNotification };
