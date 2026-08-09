require('dotenv').config();
const admin = require('firebase-admin');
const jwt = require('jsonwebtoken');
const User = require('../models/user');

const { sendNotification, notifyProfessionals } = require('../helper/notificationHelper');
const { registerFcmToken } = require('../utils/deviceRegistration');

const isProfessionalProfileComplete = (user) =>
  user?.role !== 'professional' ? true : Boolean(user?.name && user?.email && user?.contact_no);

// Verify ID token
const verifyIdTokenAndLogin = async (req, res) => {
  try {
    const { idToken, contact_number, fcmToken } = req.body;
    if (!idToken || !contact_number) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    // Format contact number
    let formattedContactNumber = contact_number.startsWith('+91')
      ? contact_number.substring(3)
      : contact_number;

    const user = await User.findOne({ contact_no: formattedContactNumber });
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found with that contact number' });
    }
    if (!user.isVerified) {
      return res.status(401).json({ success: false, message: 'Please verify your email.' });
    }
    if (user.status === 'Block') {
      return res.status(401).json({ success: false, message: 'User is blocked. Contact support.' });
    }

    // Register FCM token in devices[] array if available
    if (fcmToken) {
      await registerFcmToken(user._id, fcmToken, 'mobile');
    }

    // Generate JWT tokens
    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      entity_id: user.entity_id,
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });
    const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
      expiresIn: '60d',
    });

    user.refreshToken = refreshToken;
    user.lastLogin = new Date();
    await user.save();

    // 🔔 Send login success notification to all registered devices
    const userTokens = (user.devices || []).map((d) => d.fcmToken).filter(Boolean);
    if (userTokens.length > 0) {
      await sendNotification(
        user._id,
        userTokens,
        'Login Successful',
        `Welcome back, ${user.name || 'User'}!`,
      );
    }

    res.status(200).json({
      success: true,
      message: 'Login successful',
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        entity_id: user.entity_id,
        isNewUser: user.isNewUser,
        referral_code: user.referral_code,
        profileComplete: isProfessionalProfileComplete(user),
      },
    });
  } catch (error) {
    console.error('Error verifying token:', error.message);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
};

module.exports = {
  verifyIdTokenAndLogin,
};
