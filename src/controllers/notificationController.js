const Notification = require('../models/notification');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');
const logger = require('../utils/logger');
const mongoose = require('mongoose');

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

  if (!userId) {
    return error(res, 400, 'User ID not found in request.');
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

module.exports = {
  markNotificationAsOpened,
  getUserNotifications,
};
