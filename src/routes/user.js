const express = require('express');
const {
  getUserDetails,
  updateUserDetails,
  getAllUsers,
  blockUser,
  changeUserRole,
  deleteUser,
  getUserDetailsById,
  searchUsers, // Import searchUsers
} = require('../controllers/user');
const userController = require('../controllers/user'); // Import the entire controller
const { updateEntityTiming } = require('../controllers/entity');
const authMiddleware = require('../middlewares/auth');
const userRouter = express.Router();
userRouter.get('/profile', getUserDetails);
userRouter.get('/all', authMiddleware.authorize('admin'), getAllUsers); // Admin only
userRouter.get('/:userId', getUserDetailsById); // Admin only
userRouter.put('/block/:userId', blockUser); // Admin only
userRouter.put('/role/:userId', changeUserRole); // Admin only
userRouter.delete('/:userId', deleteUser); // Admin only
userRouter.put('/entity/timing', updateEntityTiming);
userRouter.get('/search', userController.searchUsers);

module.exports = userRouter;
