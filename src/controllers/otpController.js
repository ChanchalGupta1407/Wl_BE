const User = require('../models/user');
const jwt = require('jsonwebtoken');


exports.sendOtp = async (req, res) => {
  const { contact_no } = req.body;
  
  if (!contact_no) {
    return res.status(400).json({
      success: false,
      message: "Contact number is required"
    });
  }

  try {
    
    const contactNoStr = contact_no.toString().trim();
    
    const user = await User.findOne({ 
      contact_no: contactNoStr,
      role: "professional" 
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Professional not found with this contact number"
      });
    }

    if (user.isVerified !== true) {

      return res.status(401).json({
        success: false,
        message: "Account not verified. Please verify your email first.",
        debug: {
          isVerified: user.isVerified,
          isVerifiedType: typeof user.isVerified
        }
      });
    }

 
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 2 * 60000); 

    
    user.otp = otp;
    user.otpExpiry = otpExpiry;
    await user.save();

    res.status(200).json({
      success: true,
      message: "OTP sent successfully"
     
    });
  } catch (error) {
    console.error("Send OTP Error:", error);
    res.status(500).json({
      success: false,
      message: "Error sending OTP",
      error: error.message
    });
  }
};

exports.verifyOtp = async (req, res) => {
  const { contact_no, otp } = req.body;

  if (!contact_no || !otp) {
    return res.status(400).json({
      success: false,
      message: "Contact number and OTP are required"
    });
  }

  try {
    const contactNoStr = contact_no.toString().trim();
    
    const user = await User.findOne({ 
      contact_no: contactNoStr, 
      role: "professional",
      otpExpiry: { $gt: Date.now() } 
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid OTP or OTP expired"
      });
    }

    if (user.otp !== otp.toString().trim()) {
      return res.status(401).json({
        success: false,
        message: "Invalid OTP"
      });
    }

   
    user.otp = null;
    user.otpExpiry = null;
    await user.save();

   
    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      isOtpAuth: true 
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: "15m",
      algorithm: "HS256",
    });
    
    const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
      expiresIn: "7d",
      algorithm: "HS256",
    });

   
    user.refreshToken = refreshToken;
    await user.save();

    const responseData = {
      id: user._id,
      name: user.name,
      email: user.email,
      contact_no: user.contact_no,
      role: user.role,
      isNewUser: user.isNewUser,
    };

    res.status(200).json({
      success: true,
      message: "Login successful",
      accessToken: accessToken,
      refreshToken: refreshToken,
      user: responseData,
    });
  } catch (error) {
    console.error("Verify OTP Error:", error);
    res.status(500).json({
      success: false,
      message: "Error verifying OTP",
      error: error.message
    });
  }
};