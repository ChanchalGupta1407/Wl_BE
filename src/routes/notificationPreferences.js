const express = require('express');
const { auth } = require('../middlewares/auth');
const notificationPreferencesController = require('../controllers/notificationPreferencesController');

const router = express.Router();

router
  .route('/user/notification-preferences')
  .get(auth, notificationPreferencesController.getNotificationPreferences)
  .put(auth, notificationPreferencesController.updateNotificationPreferences);

module.exports = router;