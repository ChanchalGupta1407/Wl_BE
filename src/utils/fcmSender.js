require('dotenv').config();
const admin = require('../config/firebaseAdmin');
const User = require('../models/user');
const logger = require('../utils/logger');

// notification function
const sendNotification = async (userId, fcmTokens, title, body, data = {}) => {
  // Support both single token (backward compatibility) and array of tokens
  const tokens = Array.isArray(fcmTokens) ? fcmTokens : [fcmTokens].filter(Boolean);

  if (tokens.length === 0) {
    logger.warn(`No FCM tokens provided for user ${userId}. Skipping push notification.`);
    return;
  }

  const MAX_RETRIES = 2;
  let attempts = 0;

  while (attempts < MAX_RETRIES) {
    try {
      const message = {
        tokens: tokens,
        data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
        android: {
          notification: {
            clickAction: 'FLUTTER_NOTIFICATION_CLICK',
            channelId: 'high_importance_channel',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
              contentAvailable: true, // Crucial for background delivery
            },
          },
        },
      };

      // Only add notification block if it's NOT a silent push
      if (title || body) {
        message.notification = { title, body };
      }

      const response = await admin.messaging().sendEachForMulticast(message);
      logger.info(
        `FCM multicast sent successfully to ${tokens.length} tokens for user ${userId} (Success: ${response.successCount}, Failure: ${response.failureCount})`,
      );

      // Handle invalid tokens
      if (response.failureCount > 0) {
        const invalidTokens = [];
        response.responses.forEach((resp, idx) => {
          if (!resp.success) {
            const error = resp.error;
            if (
              error.code === 'messaging/invalid-registration-token' ||
              error.code === 'messaging/registration-token-not-registered' ||
              error.code === 'messaging/unregistered'
            ) {
              invalidTokens.push(tokens[idx]);
            }
          }
        });

        if (invalidTokens.length > 0) {
          logger.warn(
            `Detected ${invalidTokens.length} invalid tokens for user ${userId}. Removing them.`,
          );
          await User.findByIdAndUpdate(userId, {
            $pull: { devices: { fcmToken: { $in: invalidTokens } } },
          });
        }
      }

      return response;
    } catch (error) {
      attempts++;
      logger.error(
        `Error sending multicast FCM to user ${userId} (attempt ${attempts}/${MAX_RETRIES}):`,
        error,
      );
      if (attempts < MAX_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * Math.pow(2, attempts - 1)));
      }
    }
  }
  throw new Error(`Failed to send multicast FCM to user ${userId} after ${MAX_RETRIES} attempts.`);
};

module.exports = { sendNotification };
