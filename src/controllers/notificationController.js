const Notification = require('../models/notification');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');
const logger = require('../utils/logger');
const mongoose = require('mongoose');
const User = require('../models/user');
const { sendNotification, notifyProfessionals } = require('../helper/notificationHelper');

/**
 * @description Marks a notification as opened.
 * @route PUT /api/notifications/:notificationId/open
 * @param {object} req - The request object containing notification ID in params.
 * @param {object} res - The response object.
 */
const markNotificationAsOpened = asyncErrorHandler(async (req, res) => {
  const { notificationId } = req.params;
  const userId = req.user.user_id; // Assuming user ID is available from authentication middleware

  if (!isValidObjectId(notificationId)) {
    return error(res, 400, 'Invalid Notification ID.');
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId: userId, opened: false },
    { opened: true },
    { new: true },
  );

  if (!notification) {
    // If notification is not found, or already opened, or doesn't belong to the user
    return error(res, 404, 'Notification not found or already opened.');
  }

  logger.info(`Notification ${notificationId} marked as opened by user ${userId}.`);

  // TODO: Integrate with analytics platform here (e.g., Google Analytics)
  // Example: analyticsService.trackNotificationOpen(userId, notificationId, notification.type);

  success(res, 200, 'Notification marked as opened successfully.', {
    body: notification,
  });
});

/**
 * @description Retrieves historical notifications for the authenticated user.
 * @route GET /api/user/notifications
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getUserNotifications = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id; // userId is already a Mongoose ObjectId instance from auth middleware

  if (!userId || !isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const { page = 1, limit = 10, readStatus } = req.query;
  const filter = { userId: userId }; // Initialize filter with userId

  if (readStatus !== undefined) {
    filter.read = readStatus === 'true';
  }

  const notifications = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const totalCount = await Notification.countDocuments(filter);

  success(res, 200, 'User notifications fetched successfully.', {
    body: {
      notifications,
      totalCount,
      currentPage: parseInt(page),
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

/**
 * @description Sends a notification to a single user.
 * @route POST /api/admin/notifications/send-to-user
 * @param {object} req - The request object containing userId, title, and body.
 * @param {object} res - The response object.
 */
const sendNotificationToUser = asyncErrorHandler(async (req, res) => {
  const { userId, title, body } = req.body;
  if (!userId || !title || !body) {
    return error(res, 400, 'userId, title, and body are required');
  }

  const user = await User.findById(userId);
  if (!user || !user.fcmToken) {
    return error(res, 404, 'User not found or FCM token missing');
  }

  await sendNotification(user._id, user.fcmToken, title, body);
  success(res, 200, `Notification sent to ${user.name}`);
});

/**
 * @description Sends a notification to all professional users.
 * @route POST /api/admin/notifications/send-to-all-professionals
 * @param {object} req - The request object containing title and body.
 * @param {object} res - The response object.
 */
const sendNotificationToAllProfessionals = asyncErrorHandler(async (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) {
    return error(res, 400, 'title and body are required');
  }

  const professionals = await User.find({
    role: 'professional',
    status: 'Unblock',
    fcmToken: { $ne: null },
  });
  if (professionals.length === 0) {
    return error(res, 400, 'No professional users with FCM tokens found');
  }

  await Promise.allSettled(
    professionals.map((prof) => sendNotification(prof._id, prof.fcmToken, title, body)),
  );

  success(res, 200, 'Notifications sent to all professionals');
});

module.exports = {
  markNotificationAsOpened,
  getUserNotifications,
  sendNotificationToUser,
  sendNotificationToAllProfessionals,
};
