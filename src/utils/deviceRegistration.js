const User = require('../models/user');
const logger = require('./logger');

/**
 * @description Registers or updates an FCM token in the user's devices array.
 * Extracted from registerDevice controller to be reusable across auth flows.
 *
 * - Ensures one-token-one-user policy (removes from other users first)
 * - Upserts into the current user's devices array
 * - Limits to 5 devices max (keeps most recently used)
 *
 * @param {string|import('mongoose').Types.ObjectId} userId - The user's _id
 * @param {string} fcmToken - The FCM registration token
 * @param {string} [platform='web'] - Device platform ('android' | 'ios' | 'web')
 */
const registerFcmToken = async (userId, fcmToken, platform = 'web') => {
  if (!fcmToken || !userId) return;

  try {
    // 1. Remove this token from any other user (security: one token, one user)
    await User.updateMany(
      { _id: { $ne: userId }, 'devices.fcmToken': fcmToken },
      { $pull: { devices: { fcmToken } } },
    );

    // 2. Add or update the token for the current user
    const user = await User.findById(userId);
    if (!user) {
      logger.warn(`[registerFcmToken] User ${userId} not found, skipping device registration.`);
      return;
    }

    const existingDeviceIndex = user.devices.findIndex((d) => d.fcmToken === fcmToken);

    if (existingDeviceIndex > -1) {
      // Update existing device
      user.devices[existingDeviceIndex].platform =
        platform || user.devices[existingDeviceIndex].platform;
      user.devices[existingDeviceIndex].lastUsed = new Date();
    } else {
      // Add new device
      user.devices.push({
        fcmToken,
        platform: platform || 'web',
        lastUsed: new Date(),
      });
    }

    // Limit to 5 devices to prevent array bloat
    if (user.devices.length > 5) {
      user.devices.sort((a, b) => b.lastUsed - a.lastUsed);
      user.devices = user.devices.slice(0, 5);
    }

    await user.save();
    logger.info(
      `[registerFcmToken] FCM token registered for user ${userId} (platform: ${platform})`,
    );
  } catch (err) {
    // Non-fatal: don't break the login flow if device registration fails
    logger.error(`[registerFcmToken] Failed to register FCM token for user ${userId}:`, err);
  }
};

module.exports = { registerFcmToken };
