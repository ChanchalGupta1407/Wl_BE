const express = require("express");
const auth = require("../middlewares/auth");
const {
  getUserDetails,
  updateUserDetails,
  getAllUsers,
  blockUser,
  changeUserRole,
  deleteUser,
} = require("../controllers/user");
const { updateEntityTiming } = require("../controllers/entity");
const userRouter = express.Router();
userRouter.get("/profile", auth, getUserDetails);
userRouter.put("/profile", auth, updateUserDetails);
userRouter.get("/all", auth, getAllUsers); // Admin only
userRouter.put("/user/block/:userId", auth, blockUser); // Admin only
userRouter.put("/user/role/:userId", auth, changeUserRole); // Admin only
userRouter.delete("/user/:userId", auth, deleteUser); // Admin only
userRouter.put("/user/entity/timing", auth, updateEntityTiming);
module.exports = userRouter;
