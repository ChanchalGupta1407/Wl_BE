require('dotenv').config();
const admin = require("firebase-admin");
const jwt = require("../middlewares/auth");
const User = require("../models/user");

// notification function
const sendNotification = async (fcmToken, title, body, data = {}) => {
  try {
    const message = {
      token: fcmToken,
      notification: { title, body },
      data, 
    };

    const response = await admin.messaging().send(message);
    console.log("Notification sent successfully:", response);
    return response;
  } catch (error) {
    console.error("Error sending notification:", error);
    throw error;
  }
};

// notify all professionals about new offers
const notifyProfessionals = async (professionals,title, body) => {
 try{
  for (const prof of professionals) {
    await sendNotification(
      prof.fcmToken,
      title,
      body,
      { msg: `Hi ${prof.name}, a new offer has been posted: ${title}` }
    );
  }
} catch (err) {
  console.error(err.message)
}
};



// Verify ID token
const verifyIdTokenAndLogin = async (req, res) => {
  try {
    const { idToken, contact_number, fcmToken } = req.body;
    if (!idToken || !contact_number) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Format contact number
    let formattedContactNumber = contact_number.startsWith("+91")
      ? contact_number.substring(3)
      : contact_number;

    const user = await User.findOne({ contact_no: formattedContactNumber });
    if (!user) {
      return res.status(401).json({ success: false, message: "User not found" });
    }
        if (!user.isVerified) {
      return res.status(401).json({ success: false, message: "Please verify your email." });
    }
    if (user.status === "Block") {
      return res.status(401).json({ success: false, message: "User is blocked. Contact support." });
    }

    // Save FCM token if available
    if (fcmToken) {
      user.fcmToken = fcmToken;
      await user.save();
    }

    // Generate JWT tokens
    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      entity_id: user.entity_id,
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "15m" });
    const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, { expiresIn: "7d" });

    user.refreshToken = refreshToken;
    await user.save();

    // 🔔 Send login success notification 
    if (user.fcmToken) {
      await sendNotification(
        user.fcmToken,
        "Login Successful",
        `Welcome back, ${user.name || "User"}!`
      );
    }

    res.status(200).json({
      success: true,
      message: "Login successful",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        entity_id: user.entity_id,
        isNewUser: user.isNewUser,
      },
    });
  } catch (error) {
    console.error("Error verifying token:", error.message);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};

module.exports = {
  verifyIdTokenAndLogin,
  notifyProfessionals,
  sendNotification
};
