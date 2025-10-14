const express = require('express');
const router = express.Router();
const User = require('../models/user');
const { sendNotification, notifyProfessionals } = require('../helper/notificationHelper');
const { auth } = require('../middlewares/auth'); // Import auth middleware
const { markNotificationAsOpened, getUserNotifications } = require('../controllers/notificationController'); // Import new controller

//Send notification to a single user
router.post('/send-to-user', async (req, res) => {
  try {
    const { userId, title, body } = req.body;
    if (!userId || !title || !body) {
      return res.status(400).json({
        success: false,
        message: 'userId, title, and body are required',
      });
    }

    const user = await User.findById(userId);
    if (!user || !user.fcmToken) {
      return res.status(404).json({
        success: false,
        message: 'User not found or FCM token missing',
      });
    }

    try {
      await sendNotification(user, title, body);
      return res.status(200).json({ success: true, message: `Notification sent to ${user.name}` });
    } catch (err) {
      console.error('FCM Error:', err.message);
      return res.status(500).json({ success: false, message: 'Failed to send notification' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Send notification to all professionals
router.post('/send-to-all-professionals', async (req, res) => {
  try {
    const { title, body } = req.body;
    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'title and body are required' });
    }

    const professionals = await User.find({
      role: 'professional',
      status: 'Unblock',
      fcmToken: { $ne: null },
    });
    if (professionals.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No professional users with FCM tokens found',
      });
    }

    // Send notifications in parallel
    const results = await Promise.allSettled(
      professionals.map((prof) => notifyProfessionals(professionals, title, body)),
    );

    const successCount = results.filter((r) => r.status === 'fulfilled').length;
    const failedCount = results.filter((r) => r.status === 'rejected').length;

    res.status(200).json({
      success: true,
      message: `Notifications sent. Success: ${successCount}, Failed: ${failedCount}`,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Route to mark a notification as opened
router.put('/notifications/:notificationId/open', auth, markNotificationAsOpened);

// Route to get user-specific notifications
router.get('/notifications', getUserNotifications);

module.exports = router;
