// This file was originally used to set up a BullMQ queue for asynchronous notification processing.
// For a new startup with low user volume, the overhead of maintaining a separate Redis instance
// for the queue was deemed unnecessary. The notification logic has been refactored to
// send notifications directly.
//
// The original BullMQ/IORedis setup is commented out below for future reference.
// If the application scales and requires robust asynchronous processing,
// consider re-enabling this or migrating to a managed queuing service (e.g., AWS SQS, ElastiCache).

// const { Queue, Worker } = require('bullmq');
// const IORedis = require('ioredis');
const dotenv = require('dotenv');

const { emitNotification } = require('../utils/socketService'); // Import Socket.io emitter
const { sendEmail } = require('../helper/emailService'); // Import Email sender
const { sendWhatsAppMessage, sendWhatsAppTemplate } = require('../helper/whatsappService'); // Import WhatsApp sender
const logger = require('./logger'); // Import the logger
const User = require('../models/user'); // Import User model
const Notification = require('../models/notification'); // Import Notification model
const { sendNotification: sendFCMNotification } = require('./fcmSender'); // Import FCM sender

dotenv.config();

// Commented out: Original Redis connection and BullMQ setup
/*
const connection = new IORedis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

const notificationQueue = new Queue('notificationQueue', { connection });

const setupNotificationWorker = () => {
  const worker = new Worker(
    'notificationQueue',
    async (job) => {
      // ... original worker logic ...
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
*/

/**
 * Directly sends various types of notifications (FCM, Email, Socket.io) based on user preferences.
 * This function replaces the BullMQ worker logic for direct, synchronous (or pseudo-synchronous) delivery.
 *
 * @param {object} notificationData - The data for the notification.
 * @param {string} notificationData.notificationId - The ID of the notification document in the database.
 * @param {string} notificationData.userId - The ID of the target user.
 * @param {string} notificationData.type - The type of notification (e.g., 'BOOKING_CONFIRMED').
 * @param {string} notificationData.message - The rendered message content.
 * @param {string} [notificationData.fcmTitle] - Title for FCM push notification.
 * @param {string} [notificationData.fcmBody] - Body for FCM push notification.
 * @param {object} [notificationData.fcmData] - Additional data for FCM.
 * @param {string} [notificationData.emailSubject] - Subject for email notification.
 * @param {string} [notificationData.emailTemplateName] - Template name for email.
 * @param {object} [notificationData.emailTemplateData] - Data for email template.
 */
const sendNotificationDirectly = async ({
  notificationId,
  userId,
  type,
  message,
  fcmTitle,
  fcmBody,
  fcmData,
  emailSubject,
  emailTemplateName,
  emailTemplateData,
  emailOptions,
  whatsappMessage,
  whatsappTemplateName,
  whatsappTemplateContext,
}) => {
  const jobId = `direct-${notificationId}`; // Create a pseudo job ID for logging consistency
  logger.info(`Processing direct notification: ${jobId} for notification ID: ${notificationId}`);

  const targetUser = await User.findById(userId).select(
    'name notificationPreferences devices email contact_no',
  );
  const notificationDoc = await Notification.findById(notificationId);

  console.log(
    `[DEBUG] Notification ${notificationId} for User: ${userId} (${targetUser?.name || 'Unknown'})`,
  );
  console.log(`[DEBUG] Target Email: ${targetUser?.email || 'MISSING'}`);

  if (!notificationDoc) {
    logger.warn(`Notification document ${notificationId} not found for job ${jobId}. Skipping.`);
    return;
  }

  if (!targetUser) {
    logger.warn(`User ${userId} not found for notification job ${jobId}. Skipping.`);
    // Update notification status to failed for all channels if user not found
    notificationDoc.deliveryStatus.fcm = {
      status: 'FAILED',
      response: { message: 'User not found' },
    };
    notificationDoc.deliveryStatus.email = {
      status: 'FAILED',
      response: { message: 'User not found' },
    };
    notificationDoc.deliveryStatus.socket = {
      status: 'FAILED',
      response: { message: 'User not found' },
    };
    notificationDoc.deliveryStatus.whatsapp = {
      status: 'FAILED',
      response: { message: 'User not found' },
    };
    await notificationDoc.save();
    return;
  }

  const userPreferences = targetUser.notificationPreferences;

  // Check if user has EXPLICITLY opted out of this notification type.
  // Default is opt-in: missing/undefined types are treated as enabled.
  if (
    userPreferences &&
    userPreferences.notificationTypes &&
    userPreferences.notificationTypes[type.toLowerCase()] === false
  ) {
    logger.info(
      `User ${userId} has opted out of notification type '${type}'. Skipping job ${jobId}.`,
    );
    notificationDoc.deliveryStatus.fcm = {
      status: 'SKIPPED',
      response: { message: 'User opted out' },
    };
    notificationDoc.deliveryStatus.email = {
      status: 'SKIPPED',
      response: { message: 'User opted out' },
    };
    notificationDoc.deliveryStatus.socket = {
      status: 'SKIPPED',
      response: { message: 'User opted out' },
    };
    notificationDoc.deliveryStatus.whatsapp = {
      status: 'SKIPPED',
      response: { message: 'User opted out' },
    };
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
    if (startHour < endHour) {
      // Quiet hours within the same day
      inQuietHours = currentHour >= startHour && currentHour < endHour;
    } else {
      // Quiet hours span across midnight
      inQuietHours = currentHour >= startHour || currentHour < endHour;
    }

    if (inQuietHours) {
      logger.info(
        `User ${userId} is in quiet hours. Skipping immediate notification for job ${jobId}.`,
      );
      notificationDoc.deliveryStatus.fcm = {
        status: 'SKIPPED',
        response: { message: 'Quiet hours' },
      };
      notificationDoc.deliveryStatus.email = {
        status: 'SKIPPED',
        response: { message: 'Quiet hours' },
      };
      notificationDoc.deliveryStatus.socket = {
        status: 'SKIPPED',
        response: { message: 'Quiet hours' },
      };
      notificationDoc.deliveryStatus.whatsapp = {
        status: 'SKIPPED',
        response: { message: 'Quiet hours' },
      };
      await notificationDoc.save();
      return;
    }
  }

  // Send push notification (if devices exist and details are provided)
  const shouldSendFCM = !userPreferences || userPreferences.receivePushNotifications !== false;
  const fcmTokens = (targetUser.devices || []).map((d) => d.fcmToken).filter(Boolean);

  if (shouldSendFCM && fcmTokens.length > 0 && fcmTitle && fcmBody) {
    try {
      // SMART HANDOVER: Check if user was active in the last 30 seconds
      // We use updatedAt as a proxy for activity since it updates on profile/state changes
      const lastActive = targetUser.updatedAt;
      // Temporarily disabled (always false) to ensure system push notifications are delivered to the phone tray
      const isActiveNow = false; // lastActive && new Date() - new Date(lastActive) < 30000;

      // Standardize fcmData for deep linking
      const enrichedFcmData = {
        ...(fcmData || {}),
        notificationId: notificationId.toString(),
        userId: userId.toString(),
        click_action: 'FLUTTER_NOTIFICATION_CLICK',
        isSilent: isActiveNow ? 'true' : 'false',
      };

      // If active, we omit the 'notification' block to make it a data-only (silent) push
      const fcmOptions = {
        userId,
        fcmTokens,
        title: isActiveNow ? null : fcmTitle,
        body: isActiveNow ? null : fcmBody,
        data: enrichedFcmData,
      };

      const fcmResponse = await sendFCMNotification(
        fcmOptions.userId,
        fcmOptions.fcmTokens,
        fcmOptions.title,
        fcmOptions.body,
        fcmOptions.data,
      );
      notificationDoc.deliveryStatus.fcm = { status: 'SENT', response: fcmResponse };
      logger.info(
        `FCM ${isActiveNow ? 'silent' : 'visible'} multicast sent for job ${jobId} to user ${userId}`,
      );
    } catch (fcmError) {
      notificationDoc.deliveryStatus.fcm = {
        status: 'FAILED',
        response: { message: fcmError.message, stack: fcmError.stack },
      };
      logger.error(`Failed to send FCM for job ${jobId} to user ${userId}:`, fcmError);
    }
  } else {
    notificationDoc.deliveryStatus.fcm = {
      status: 'SKIPPED',
      response: { message: 'Conditions not met for FCM or no devices' },
    };
  }

  // Send email notification
  const shouldSendEmail = !userPreferences || userPreferences.receiveEmailNotifications !== false;
  if (shouldSendEmail && targetUser.email && emailSubject && emailTemplateName) {
    console.log(`[DEBUG] Sending Email to ${targetUser.email} using template ${emailTemplateName}`);
    try {
      const emailResponse = await sendEmail(
        targetUser.email,
        emailSubject,
        emailTemplateName,
        emailTemplateData,
        { ...(emailOptions || {}), logo: process.env.LOGO_URL, roundLogo: process.env.ROUND_LOGO, isTransactional: true },
      );
      notificationDoc.deliveryStatus.email = { status: 'SENT', response: emailResponse };
      logger.info(`Email sent for job ${jobId} to user ${userId}`);
    } catch (emailError) {
      notificationDoc.deliveryStatus.email = {
        status: 'FAILED',
        response: { message: emailError.message, stack: emailError.stack },
      };
      logger.error(`Failed to send email for job ${jobId} to user ${userId}:`, emailError);
    }
  } else {
    notificationDoc.deliveryStatus.email = {
      status: 'SKIPPED',
      response: { message: 'Conditions not met for Email' },
    };
  }

  // Emit socket.io notification
  try {
    emitNotification(userId, type, message, fcmData);
    notificationDoc.deliveryStatus.socket = {
      status: 'EMITTED',
      response: { message: 'Socket.io notification emitted' },
    };
    logger.info(`Socket.io notification emitted for job ${jobId} to user ${userId}`);
  } catch (socketError) {
    notificationDoc.deliveryStatus.socket = {
      status: 'FAILED',
      response: { message: socketError.message, stack: socketError.stack },
    };
    logger.error(
      `Failed to emit Socket.io notification for job ${jobId} to user ${userId}:`,
      socketError,
    );
  }

  // Send WhatsApp notification
  // Default whatsappMessage to fcmBody if not explicitly provided
  const finalWhatsappMessage = whatsappMessage !== undefined ? whatsappMessage : fcmBody;

  // WhatsApp is hard-disabled for now due to sandbox limitations (no real number)
  // const shouldSendWhatsapp =
  //   !userPreferences || userPreferences.receiveWhatsappNotifications !== false;
  const shouldSendWhatsapp = false;
  if (shouldSendWhatsapp && targetUser.contact_no) {
    try {
      let whatsappResponse = null;

      if (whatsappTemplateName) {
        // Construct components from context (assuming array of strings for body parameters)
        let components = [];
        if (Array.isArray(whatsappTemplateContext) && whatsappTemplateContext.length > 0) {
          components.push({
            type: 'body',
            parameters: whatsappTemplateContext.map((text) => ({
              type: 'text',
              text: String(text),
            })),
          });
        }

        whatsappResponse = await sendWhatsAppTemplate(
          targetUser.contact_no,
          whatsappTemplateName,
          'en', // Default language
          components,
        );
      } else if (finalWhatsappMessage) {
        whatsappResponse = await sendWhatsAppMessage(targetUser.contact_no, finalWhatsappMessage);
      }

      if (whatsappResponse) {
        notificationDoc.deliveryStatus.whatsapp = { status: 'SENT', response: whatsappResponse };
        logger.info(
          `WhatsApp message (${whatsappTemplateName ? 'Template' : 'Text'}) sent for job ${jobId} to user ${userId}`,
        );
      } else {
        notificationDoc.deliveryStatus.whatsapp = {
          status: 'SKIPPED',
          response: { message: 'WhatsApp client not configured or missing content' },
        };
      }
    } catch (whatsappError) {
      notificationDoc.deliveryStatus.whatsapp = {
        status: 'FAILED',
        response: { message: whatsappError.message, stack: whatsappError.stack },
      };
      logger.error(`Failed to send WhatsApp for job ${jobId} to user ${userId}:`, whatsappError);
    }
  } else {
    notificationDoc.deliveryStatus.whatsapp = {
      status: 'SKIPPED',
      response: { message: 'Conditions not met for WhatsApp' },
    };
  }

  await notificationDoc.save(); // Save the updated notification document
};

module.exports = {
  // Commented out: Original BullMQ queue and worker setup
  // notificationQueue,
  // setupNotificationWorker,
  sendNotificationDirectly,
};
