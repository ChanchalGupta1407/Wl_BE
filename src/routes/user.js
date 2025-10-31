const express = require('express');
const { validateMongooseId, validateEntityId } = require('../middlewares/validators');
const {auth} = require('../middlewares/auth');
const {
  getUserDetails,
  updateUserDetails,
  blockUser,
  changeUserRole,
  deleteUser,
  getUserDetailsById,
  searchUsers,
} = require('../controllers/user');
const {
  markNotificationAsOpened,
  getUserNotifications,
} = require('../controllers/notificationController');

const userRouter = express.Router();

// Reusable validators
const validateUserId = validateEntityId('userId', 'Entity');
const validateNotificationId = validateEntityId('notificationId', 'Notification');

// Apply auth middleware to all routes
userRouter.use(auth);

// User profile routes
userRouter.get('/profile', getUserDetails);
userRouter.put('/profile', updateUserDetails);
userRouter.get('/search', searchUsers);

// User management routes
userRouter
  .route('/:userId')
  .get(validateUserId, getUserDetailsById)
  .delete(validateUserId, deleteUser);

userRouter.put('/block/:userId', validateUserId, blockUser);
userRouter.put('/role/:userId', validateUserId, changeUserRole);

// User notifications
userRouter.get('/profile/notifications', getUserNotifications);
userRouter.put(
  '/profile/notifications/:notificationId/open',
  validateNotificationId,
  markNotificationAsOpened
);

module.exports = userRouter;
