const express = require('express');
const auth = require('../middlewares/auth');
const { getUserDetails, updateUserDetails } = require('../controllers/userController');

const userRouter = express.Router();


userRouter.get("/user/details", auth, getUserDetails);
userRouter.put("/user", auth, updateUserDetails);


module.exports = userRouter;