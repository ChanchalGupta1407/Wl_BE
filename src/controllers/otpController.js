const User = require("../models/user");
const jwt = require("jsonwebtoken");
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const { validateRequiredFields } = require("../utils/validationHelpers");

exports.sendOtp = asyncErrorHandler(async (req, res) => {
  const { contact_no } = req.body;

  const validationError = validateRequiredFields(req.body, ["contact_no"]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const contactNoStr = contact_no.toString().trim();

  const user = await User.findOne({
    contact_no: contactNoStr,
    role: "professional",
  });

  if (!user) {
    return error(res, 404, "Professional not found with this contact number");
  }

  if (user.isVerified !== true) {
    return error(
      res,
      401,
      "Account not verified. Please verify your email first.",
      {
        debug: {
          isVerified: user.isVerified,
          isVerifiedType: typeof user.isVerified,
        },
      },
    );
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const otpExpiry = new Date(Date.now() + 2 * 60000);

  user.otp = otp;
  user.otpExpiry = otpExpiry;
  await user.save();

  success(res, 200, "OTP sent successfully");
});
exports.verifyOtp = asyncErrorHandler(async (req, res) => {
  const { contact_no, otp } = req.body;

  const validationError = validateRequiredFields(req.body, [
    "contact_no",
    "otp",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const contactNoStr = contact_no.toString().trim();

  const user = await User.findOne({
    contact_no: contactNoStr,
    role: "professional",
    otpExpiry: { $gt: Date.now() },
  });

  if (!user) {
    return error(res, 401, "Invalid OTP or OTP expired");
  }

  if (user.otp !== otp.toString().trim()) {
    return error(res, 401, "Invalid OTP");
  }

  user.otp = null;
  user.otpExpiry = null;
  await user.save();

  const payload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    isOtpAuth: true,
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

  success(res, 200, "Login successful", {
    accessToken: accessToken,
    refreshToken: refreshToken,
    user: responseData,
  });
});
