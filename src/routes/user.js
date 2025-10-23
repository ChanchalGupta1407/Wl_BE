const express = require('express');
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
const authMiddleware = require('../middlewares/auth');
const userRouter = express.Router();
userRouter.get('/profile', getUserDetails);
userRouter.get('/search', searchUsers);
userRouter
  .route('/:userId')
  .get(getUserDetailsById)
  .delete(deleteUser);
userRouter.put('/block/:userId', blockUser);
userRouter.put('/role/:userId', changeUserRole);

// User-specific notifications
userRouter.put('/profile/notifications/:notificationId/open', markNotificationAsOpened);
userRouter.get('/profile/notifications', getUserNotifications);

module.exports = userRouter;
