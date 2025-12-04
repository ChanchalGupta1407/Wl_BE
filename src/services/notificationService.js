const Notification = require('../models/notification');
// const { sendNotificationDirectly } = require('../utils/queue'); // REMOVE THIS LINE
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');
const { renderTemplate } = require('../utils/templateService');
const { snsClient, NOTIFICATION_SNS_TOPIC_ARN } = require('../config/aws'); // Import SNS client and ARN
const { PublishCommand } = require('@aws-sdk/client-sns'); // Import PublishCommand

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
) => {
  try {
    const message = await renderTemplate(templateName, templateData);

    // 1. Create database notification
    const newNotification = await Notification.create({
      userId: userId,
      type: type,
      message: message,
      bookingId: bookingId,
      // Initialize deliveryStatus to PENDING or appropriate status
      deliveryStatus: {
        fcm: { status: 'PENDING', response: null },
        email: { status: 'PENDING', response: null },
        socket: { status: 'PENDING', response: null },
      },
    });

    // 2. Prepare message for SNS
    const snsMessage = {
      notificationId: newNotification._id.toString(), // Convert ObjectId to string
      userId: userId.toString(), // Convert ObjectId to string
      type: type,
      message: message,
      fcmTitle: fcmTitle,
      fcmBody: fcmBody,
      fcmData: fcmData,
      emailSubject: emailSubject,
      emailTemplateName: emailTemplateName,
      emailTemplateData: emailTemplateData,
    };

    // 3. Publish message to SNS Topic
    const publishParams = {
      TopicArn: NOTIFICATION_SNS_TOPIC_ARN,
      Message: JSON.stringify(snsMessage),
      MessageAttributes: {
        notificationType: {
          DataType: 'String',
          StringValue: type,
        },
        userId: {
          DataType: 'String',
          StringValue: userId.toString(),
        },
      },
    };

    await snsClient.send(new PublishCommand(publishParams));
    logger.info(`Notification published to SNS for user ${userId}: ${message}`);
    return newNotification;
  } catch (error) {
    logger.error('Error in createAndQueueNotification:', error);
    throw error;
  }
};

module.exports = {
  createAndQueueNotification,
};
