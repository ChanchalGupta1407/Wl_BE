require("dotenv").config();
const admin = require("firebase-admin");
const User = require("../models/user");

// notification function
const sendNotification = async (fcmToken, title, body, data = {}) => {
  try {
    const message = {
      token: fcmToken,
      notification: { title, body },
      data,
    };

    const response = await admin.messaging().send(message);
    console.log("Notification sent successfully:", response);
    return response;
  } catch (error) {
    console.error("Error sending notification:", error);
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

module.exports = {
  sendNotification,
  notifyProfessionals,
};
