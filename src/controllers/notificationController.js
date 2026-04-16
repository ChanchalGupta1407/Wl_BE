const Notification = require('../models/notification');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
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

  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { $set: { opened: true } },
    { new: true },
  );

  if (!notification) {
    return error(res, 404, 'Notification not found.');
  }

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

  const { page = 1, limit = 10, readStatus } = req.query;
  const parsedPage = parseInt(page);
  const parsedLimit = parseInt(limit);
  const filter = { userId: userId }; // Initialize filter with userId

  if (readStatus !== undefined) {
    filter.opened = readStatus === 'true';
  }

  // Use $facet to combine data + count in a single query
  const [result] = await Notification.aggregate([
    { $match: filter },
    {
      $facet: {
        notifications: [
          { $sort: { createdAt: -1 } },
          { $skip: (parsedPage - 1) * parsedLimit },
          { $limit: parsedLimit },
        ],
        totalCount: [{ $count: 'count' }],
      },
    },
  ]);

  const notifications = result.notifications;
  const totalCount = result.totalCount[0]?.count || 0;

  success(res, 200, 'User notifications fetched successfully.', {
    body: {
      notifications,
      totalCount,
      currentPage: parsedPage,
      totalPages: Math.ceil(totalCount / parsedLimit),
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
  if (!user) {
    return error(res, 404, 'User not found');
  }

  const tokens = (user.devices || []).map((d) => d.fcmToken).filter(Boolean);
  if (tokens.length === 0) {
    return error(res, 400, 'User has no registered devices for push notifications');
  }

  await sendNotification(user._id, tokens, title, body);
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

  // Query on the actual devices array field, not the virtual fcmToken
  const professionals = await User.find({
    role: 'professional',
    status: 'Unblock',
    'devices.0': { $exists: true },
  });
  if (professionals.length === 0) {
    return error(res, 400, 'No professional users with registered devices found');
  }

  await Promise.allSettled(
    professionals.map((prof) => {
      const tokens = prof.devices.map((d) => d.fcmToken).filter(Boolean);
      return sendNotification(prof._id, tokens, title, body);
    }),
  );

  success(res, 200, `Notifications sent to ${professionals.length} professionals`);
});

const clearUserNotifications = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  await Notification.deleteMany({ userId });

  success(res, 200, 'All notifications cleared successfully.');
});

module.exports = {
  markNotificationAsOpened,
  getUserNotifications,
  sendNotificationToUser,
  sendNotificationToAllProfessionals,
  clearUserNotifications,
};
