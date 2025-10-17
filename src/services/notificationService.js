const Notification = require('../models/notification');
const { sendNotificationDirectly } = require('../utils/queue'); // Updated: Import direct sender
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const logger = require('../utils/logger');
const { renderTemplate } = require('../utils/templateService'); // Import templateService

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
    });

    // 2. Directly send notification (replaces queueing for low-volume scenarios)
    await sendNotificationDirectly({
      notificationId: newNotification._id, // Pass the DB notification ID
      userId: userId,
      type: type,
      message: message, // Pass the rendered message
      fcmTitle: fcmTitle,
      fcmBody: fcmBody,
      fcmData: fcmData,
      emailSubject: emailSubject,
      emailTemplateName: emailTemplateName,
      emailTemplateData: emailTemplateData,
    });

    logger.info(`Notification created and sent directly for user ${userId}: ${message}`);
    return newNotification;
  } catch (error) {
    logger.error('Error in createAndQueueNotification:', error);
    throw error;
  }
};

module.exports = {
  createAndQueueNotification,
};
