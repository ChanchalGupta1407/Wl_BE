const express = require('express');
const auth = require('../middlewares/auth');
const { getUserDetails, updateUserDetails, getUsers } = require('../controllers/userController');
const userRouter = express.Router();
userRouter.get("/user/details", auth, getUserDetails);
userRouter.put("/user", auth, updateUserDetails);
userRouter.get('/users', getUsers);
module.exports = userRouter;