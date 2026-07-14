const User = require('../models/user');
const asyncHandler = require('../utils/asyncErrorHandler');
const logger = require('../utils/logger');

// @desc    Get user notification preferences
// @route   GET /api/user/notification-preferences
// @access  Private
const getNotificationPreferences = asyncHandler(async (req, res) => {
  const userId = req.user.user_id; // Assuming user ID is available from authentication middleware

  const user = await User.findById(userId).select('notificationPreferences');

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  res.status(200).json({
    success: true,
    data: user.notificationPreferences,
  });
});

// @desc    Update user notification preferences
// @route   PUT /api/user/notification-preferences
// @access  Private
const updateNotificationPreferences = asyncHandler(async (req, res) => {
  const userId = req.user.user_id; // Assuming user ID is available from authentication middleware
  const updates = req.body;

  const user = await User.findById(userId);

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  // Update only the notificationPreferences field
  if (updates.notificationPreferences) {
    // Merge existing preferences with new updates
    user.notificationPreferences = {
      ...user.notificationPreferences,
      ...updates.notificationPreferences,
      notificationTypes: {
        ...user.notificationPreferences.notificationTypes,
        ...(updates.notificationPreferences.notificationTypes || {}),
      },
      quietHours: {
        ...user.notificationPreferences.quietHours,
        ...(updates.notificationPreferences.quietHours || {}),
      },
    };
  } else {
    // If updates don't contain notificationPreferences, assume direct update to sub-fields
    user.notificationPreferences = {
      ...user.notificationPreferences,
      ...updates,
      notificationTypes: {
        ...user.notificationPreferences.notificationTypes,
        ...(updates.notificationTypes || {}),
      },
      quietHours: {
        ...user.notificationPreferences.quietHours,
        ...(updates.quietHours || {}),
      },
    };
  }

  await user.save();

  logger.info(`User ${userId} updated notification preferences.`);

  res.status(200).json({
    success: true,
    message: 'Notification preferences updated successfully',
    data: user.notificationPreferences,
  });
});

module.exports = {
  getNotificationPreferences,
  updateNotificationPreferences,
};
