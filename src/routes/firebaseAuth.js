const admin = require("firebase-admin");
const jwt = require("jsonwebtoken"); // Added missing import
const User = require("../models/User");

// Verify ID token
const verifyIdTokenAndLogin = async (req, res) => {
  try {
    // Check if the token is present in the request
    if (!req.body.idToken) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Check if the contact number is present in the request
    if (!req.body.contact_number) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Verify the ID token using Firebase Admin SDK
    const { idToken, contact_number } = req.body;
    let formattedContactNumber = contact_number;
    if (contact_number.startsWith("+91")) {
      formattedContactNumber = contact_number.substring(3);
    }
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    console.log("Decoded Token:", decodedToken); // Log the decoded token for debugging

    console.log("Contact Number:", formattedContactNumber); // Log the contact number for debugging
    // Check if the user exists in your database
    const user = await User.findOne({ contact_no: formattedContactNumber }); // Use formattedContactNumber from the request

    console.log("User Found:", user); // Log the user for debugging
    
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }

    if (user.isVerified === false) {          // is user email verified
        return res.status(401).json({
        success: false,
        message: "User is not verified. Please verify your email.",
        });
    }
    
    if (user.status === "Block") {            // is user blocked
        return res.status(401).json({
        success: false,
        message: "User is blocked. Please contact support.",
        });
    }

    // Define payload for JWT
    const payload = {
        user_id: user._id,
        email: user.email,
        role: user.role,
        entity_id: user.entity_id,
      };

    // Generate access and refresh tokens
    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "15m",
      algorithm: "HS256",
    });

    const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
      expiresIn: "7d",
      algorithm: "HS256",
    });

    // Save refresh token to the user
    user.refreshToken = refreshToken;
    await user.save();

    res.status(200).json({
      success: true,
      message: "Login successful",
      accessToken: accessToken,
      refreshToken: refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        entity_name: user.entity_name,
        address: user.address,
        opening_time: user.opening_time,
        closing_time: user.closing_time,
        status: user.status,
        role: user.role,
        isNewUser: user.isNewUser,
        entity_id: user.entity_id,
      },
    });
  } catch (error) {
    console.error("Error verifying token:", error.message); // Avoid logging sensitive details
    res.status(500).json({ success: false, message: "Internal Server Error" }); // Send proper error response
  }
};

module.exports = {
  verifyIdTokenAndLogin,
};