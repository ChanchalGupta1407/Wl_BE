const User = require('../models/User');
const jwt = require('jsonwebtoken');

// Generate and send OTP
exports.sendOtp = async (req, res) => {
  const { contact_no } = req.body;
  
  if (!contact_no) {
    return res.status(400).json({
      success: false,
      message: "Contact number is required"
    });
  }

  try {
    // Convert to string and trim any whitespace
    const contactNoStr = contact_no.toString().trim();
    
    console.log('Searching for user with contact_no:', contactNoStr);
    
    const user = await User.findOne({ 
      contact_no: contactNoStr,
      role: "professional" 
    });

    console.log('User found:', user ? 'Yes' : 'No');
    if (user) {
      console.log('User details:');
      console.log('- ID:', user._id);
      console.log('- Contact:', user.contact_no);
      console.log('- Email:', user.email);
      console.log('- Role:', user.role);
      console.log('- isVerified:', user.isVerified);
      console.log('- isVerified type:', typeof user.isVerified);
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Professional not found with this contact number"
      });
    }

    // Check isVerified with explicit boolean comparison
    if (user.isVerified !== true) {
      console.log('Verification failed. isVerified value:', user.isVerified);
      return res.status(401).json({
        success: false,
        message: "Account not verified. Please verify your email first.",
        debug: {
          isVerified: user.isVerified,
          isVerifiedType: typeof user.isVerified
        }
      });
    }

    // Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 2 * 60000); // 2 minutes

    // Save OTP to user
    user.otp = otp;
    user.otpExpiry = otpExpiry;
    await user.save();

    // Log OTP (remove in production)
    console.log(`OTP for ${contactNoStr}: ${otp}`);

    res.status(200).json({
      success: true,
      message: "OTP sent successfully"
      // Removed otp from response for security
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
    // Convert to string and trim for consistency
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

    // Clear OTP
    user.otp = null;
    user.otpExpiry = null;
    await user.save();

    // Generate tokens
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

    // Save refresh token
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