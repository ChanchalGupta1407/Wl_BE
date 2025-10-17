const express = require('express');
const {
  getNotificationPreferences,
  updateNotificationPreferences,
} = require('../controllers/notificationPreferencesController');

const router = express.Router();

router
  .route('/user/notification-preferences')
  .get(getNotificationPreferences)
  .put(updateNotificationPreferences);

module.exports = router;
