require('dotenv').config();
const admin = require('firebase-admin');
const User = require('../models/user');
const { createAndQueueNotification } = require('../services/notificationService'); // Import the new service
const logger = require('../utils/logger'); // Import the logger

// notification function
const sendNotification = async (fcmToken, title, body, data = {}) => {
  try {
    const message = {
      token: fcmToken,
      notification: { title, body },
      data,
    };

    const response = await admin.messaging().send(message);

    return response;
  } catch (error) {
    console.error('Error sending notification:', error);
    throw error;
  }
};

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

module.exports = {
  sendNotification,
  notifyProfessionals,
  sendGeneralNotification,
};
