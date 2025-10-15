const { Queue, Worker } = require('bullmq');
const IORedis = require('ioredis');
const dotenv = require('dotenv');

const { emitNotification } = require('../utils/socketService'); // Import Socket.io emitter
const { sendEmail } = require('../helper/emailService'); // Import Email sender
const logger = require('./logger'); // Import the logger
const User = require('../models/user'); // Import User model

dotenv.config();

const connection = new IORedis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

const notificationQueue = new Queue('notificationQueue', { connection });

const setupNotificationWorker = () => {
  const worker = new Worker(
    'notificationQueue',
    async (job) => {
      const { notificationId, userId, type, message, fcmTitle, fcmBody, fcmData, emailSubject, emailTemplateName, emailTemplateData } = job.data;
      const { sendNotification } = require('../helper/notificationHelper'); // Import FCM sender here to break circular dependency
      const Notification = require('../models/notification'); // Import Notification model
      
      logger.info(`Processing notification job: ${job.id} for notification ID: ${notificationId}`);

      const targetUser = await User.findById(userId).select('notificationPreferences fcmToken email');
      const notificationDoc = await Notification.findById(notificationId);

      if (!notificationDoc) {
        logger.warn(`Notification document ${notificationId} not found for job ${job.id}. Skipping.`);
        return;
      }

      if (!targetUser) {
        logger.warn(`User ${userId} not found for notification job ${job.id}. Skipping.`);
        // Update notification status to failed for all channels if user not found
        notificationDoc.deliveryStatus.fcm = { status: 'FAILED', response: { message: 'User not found' } };
        notificationDoc.deliveryStatus.email = { status: 'FAILED', response: { message: 'User not found' } };
        notificationDoc.deliveryStatus.socket = { status: 'FAILED', response: { message: 'User not found' } };
        await notificationDoc.save();
        return;
      }

      const userPreferences = targetUser.notificationPreferences;

      // Check if user wants to receive this type of notification
      if (userPreferences && userPreferences.notificationTypes && !userPreferences.notificationTypes[type.toLowerCase()]) {
        logger.info(`User ${userId} has opted out of notification type '${type}'. Skipping job ${job.id}.`);
        notificationDoc.deliveryStatus.fcm = { status: 'SKIPPED', response: { message: 'User opted out' } };
        notificationDoc.deliveryStatus.email = { status: 'SKIPPED', response: { message: 'User opted out' } };
        notificationDoc.deliveryStatus.socket = { status: 'SKIPPED', response: { message: 'User opted out' } };
        await notificationDoc.save();
        return;
      }

      // Check quiet hours (simplified for now, can be enhanced)
      if (userPreferences && userPreferences.quietHours && userPreferences.quietHours.enabled) {
        const now = new Date();
        const currentHour = now.getHours();
        const startHour = parseInt(userPreferences.quietHours.startTime.split(':')[0]);
        const endHour = parseInt(userPreferences.quietHours.endTime.split(':')[0]);

        let inQuietHours = false;
        if (startHour < endHour) { // Quiet hours within the same day
          inQuietHours = currentHour >= startHour && currentHour < endHour;
        } else { // Quiet hours span across midnight
          inQuietHours = currentHour >= startHour || currentHour < endHour;
        }

        if (inQuietHours) {
          logger.info(`User ${userId} is in quiet hours. Skipping immediate notification for job ${job.id}.`);
          notificationDoc.deliveryStatus.fcm = { status: 'SKIPPED', response: { message: 'Quiet hours' } };
          notificationDoc.deliveryStatus.email = { status: 'SKIPPED', response: { message: 'Quiet hours' } };
          notificationDoc.deliveryStatus.socket = { status: 'SKIPPED', response: { message: 'Quiet hours' } };
          await notificationDoc.save();
          return;
        }
      }

      // Send push notification (if FCM token exists and details are provided)
      if (userPreferences && userPreferences.receivePushNotifications && targetUser.fcmToken && fcmTitle && fcmBody) {
        try {
          const fcmResponse = await sendNotification(targetUser.fcmToken, fcmTitle, fcmBody, fcmData);
          notificationDoc.deliveryStatus.fcm = { status: 'SENT', response: fcmResponse };
          logger.info(`FCM sent for job ${job.id} to user ${userId}`);
        } catch (fcmError) {
          notificationDoc.deliveryStatus.fcm = { status: 'FAILED', response: { message: fcmError.message, stack: fcmError.stack } };
          logger.error(`Failed to send FCM for job ${job.id} to user ${userId}:`, fcmError);
          // Do not re-throw here, allow other channels to attempt sending
        }
      } else {
        notificationDoc.deliveryStatus.fcm = { status: 'SKIPPED', response: { message: 'Conditions not met for FCM' } };
      }

      // Send email notification
      if (userPreferences && userPreferences.receiveEmailNotifications && targetUser.email && emailSubject && emailTemplateName) {
        try {
          const emailResponse = await sendEmail(targetUser.email, emailSubject, emailTemplateName, emailTemplateData);
          notificationDoc.deliveryStatus.email = { status: 'SENT', response: emailResponse };
          logger.info(`Email sent for job ${job.id} to user ${userId}`);
        } catch (emailError) {
          notificationDoc.deliveryStatus.email = { status: 'FAILED', response: { message: emailError.message, stack: emailError.stack } };
          logger.error(`Failed to send email for job ${job.id} to user ${userId}:`, emailError);
        }
      } else {
        notificationDoc.deliveryStatus.email = { status: 'SKIPPED', response: { message: 'Conditions not met for Email' } };
      }

      // Emit socket.io notification
      try {
      
        emitNotification(userId, type, message, fcmData);
        notificationDoc.deliveryStatus.socket = { status: 'EMITTED', response: { message: 'Socket.io notification emitted' } };
        logger.info(`Socket.io notification emitted for job ${job.id} to user ${userId}`);
      } catch (socketError) {
        notificationDoc.deliveryStatus.socket = { status: 'FAILED', response: { message: socketError.message, stack: socketError.stack } };
        logger.error(`Failed to emit Socket.io notification for job ${job.id} to user ${userId}:`, socketError);
      }

      await notificationDoc.save(); // Save the updated notification document
    },
    { connection }
  );

  worker.on('completed', (job) => {
    logger.info(`Job ${job.id} completed successfully`);
  });

  worker.on('failed', (job, err) => {
    logger.error(`Job ${job.id} failed with error ${err.message}`);
  });

  logger.info('Notification worker started');
};

module.exports = {
  notificationQueue,
  setupNotificationWorker,
};