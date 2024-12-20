const jwt = require("jsonwebtoken");
const User = require("../models/User");
const mongoose = require('mongoose');


const auth = async (req, res, next) => {
  // const authHeader = req.headers["authorization"];
  // const token = req.cookies.accessToken || authHeader && authHeader.split(" ")[1] ;
  const token = req.cookies.accessToken || (req.headers.authorization && req.headers.authorization.split(" ")[1]);

  if (!token) {
    return res.status(401).json({ msg: "No token, authorization denied" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const restaurantId = mongoose.Types.ObjectId.isValid(decoded.restaurant_id)
      ? new mongoose.Types.ObjectId(decoded.restaurant_id)
      : null;

    const user = await User.findById(decoded.user_id)
      .select("-password")
      .populate("restaurant_id", "_id name");

    if (!user) {
      return res.status(401).json({ msg: "Token is not valid" });
    }

    req.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      restaurant_id: restaurantId,
    };
    req.restaurantId = restaurantId;

    next();
  } catch (err) {
    console.error("Auth Middleware Error:", err);
    // if (err.name === "TokenExpiredError") {
    //   return res.status(403).json({ msg: "Token expired, please refresh" });
    // }
    res.status(401).json({ msg: "Token is not valid", error: err.message });
  }
};



module.exports = auth;
