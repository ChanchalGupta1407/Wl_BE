const Notification = require('../models/notification');
const { sendNotificationDirectly } = require('../utils/queue'); // Import for direct processing
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');
const { renderTemplate } = require('../utils/templateService');
const { snsClient, NOTIFICATION_SNS_TOPIC_ARN } = require('../config/aws'); // Import SNS client and ARN
const { PublishCommand } = require('@aws-sdk/client-sns'); // Import PublishCommand
const mongoose = require('mongoose'); // For ObjectId conversion

// Dev/local/test environments ALWAYS use direct notifications (no AWS SNS/SQS).
// Only stage and prod use the full SNS → SQS pipeline.
// Set USE_DIRECT_NOTIFICATIONS=true in stage/prod .env to override and bypass SNS/SQS if needed.
const USE_DIRECT_NOTIFICATIONS =
  process.env.NODE_ENV === 'development' ||
  process.env.NODE_ENV === 'test' ||
  !process.env.NODE_ENV ||
  process.env.USE_DIRECT_NOTIFICATIONS === 'true';

const createAndQueueNotification = async (
  userId,
  type,
  templateName,
  templateData = {},
  fcmTitle,
  fcmBody,
  fcmData = {},
  bookingId = null,
  emailSubject = null,
  emailTemplateName = null,
  emailTemplateData = {},
  whatsappMessage = null,
  whatsappTemplateName = null,
  whatsappTemplateContext = {},
  emailOptions = {},
) => {
  try {
    const enrichedFcmData = {
      ...(fcmData || {}),
    };

    const newNotification = await Notification.create({
      userId: userId,
      type: type,
      message: fcmBody,
      data: enrichedFcmData,
      bookingId: bookingId,
      // Initialize deliveryStatus to PENDING or appropriate status
      deliveryStatus: {
        fcm: { status: 'PENDING', response: null },
        email: { status: 'PENDING', response: null },
        socket: { status: 'PENDING', response: null },
        whatsapp: { status: 'PENDING', response: null },
      },
    });

    // Prepare notification data
    const notificationData = {
      notificationId: newNotification._id.toString(),
      userId: userId.toString(),
      type: type,
      message: fcmBody,
      fcmTitle: fcmTitle,
      fcmBody: fcmBody,
      fcmData: {
        ...enrichedFcmData,
        notificationId: newNotification._id.toString(),
      },
      emailSubject: emailSubject,
      emailTemplateName: emailTemplateName,
      emailTemplateData: emailTemplateData,
      emailOptions: emailOptions,
      whatsappMessage: whatsappMessage,
      whatsappTemplateName: whatsappTemplateName,
      whatsappTemplateContext: whatsappTemplateContext,
      environment: process.env.NODE_ENV || 'development',
    };

    // LOCAL DEVELOPMENT: Bypass SNS/SQS and send directly
    if (USE_DIRECT_NOTIFICATIONS) {
      logger.info(
        `[LOCAL MODE] Sending notification directly (bypassing SNS/SQS) for user ${userId}`,
      );

      // Send notification directly without going through SNS/SQS
      // Use setImmediate to not block the current request
      setImmediate(async () => {
        try {
          await sendNotificationDirectly({
            ...notificationData,
            notificationId: new mongoose.Types.ObjectId(notificationData.notificationId),
            userId: new mongoose.Types.ObjectId(notificationData.userId),
          });
        } catch (directError) {
          logger.error(`[LOCAL MODE] Error sending notification directly:`, directError);
        }
      });

      return newNotification;
    }

    // Skip real SNS publishing in test environment
    if (process.env.NODE_ENV === 'test') {
      logger.info(`[TEST MODE] Skipping real SNS publishing for user ${userId}`);
      return newNotification;
    }

    // PRODUCTION: Publish message to SNS Topic
    const publishParams = {
      TopicArn: NOTIFICATION_SNS_TOPIC_ARN,
      Message: JSON.stringify(notificationData),
      MessageAttributes: {
        notificationType: {
          DataType: 'String',
          StringValue: type,
        },
        userId: {
          DataType: 'String',
          StringValue: userId.toString(),
        },
        environment: {
          DataType: 'String',
          StringValue: process.env.NODE_ENV || 'development',
        },
      },
    };

    await snsClient.send(new PublishCommand(publishParams));
    logger.info(`Notification published to SNS for user ${userId}`);
    return newNotification;
  } catch (error) {
    logger.error('Error in createAndQueueNotification:', error);
    throw error;
  }
};

module.exports = {
  createAndQueueNotification,
};
