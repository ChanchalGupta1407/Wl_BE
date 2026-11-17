const User = require('../models/user');
const OtpSession = require('../models/otpSession');
const Enquiry = require('../models/enquirySchema');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  checkRequiredFields,
  isProfessionalProfileComplete,
} = require('../utils/validationHelpers');
const { sendEmail } = require('../helper/emailService');

const OTP_EXPIRY_MS = 2 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getOtpExpiryMs = (source = '') => {
  return OTP_EXPIRY_MS;
};

const buildOtp = () => Math.floor(100000 + Math.random() * 900000).toString();

const buildJwtPayload = (user) => ({
  user_id: user._id,
  email: user.email,
  role: user.role,
  entity_id: user.entity_id,
  isOtpAuth: true,
});

const buildAuthResponse = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  contact_no: user.contact_no,
  role: user.role,
  isNewUser: user.isNewUser,
  profileComplete: isProfessionalProfileComplete(user),
  hasPasswordSet: user.passwordSetByUser !== false,
});

const createTokensForUser = async (user) => {
  const payload = buildJwtPayload(user);

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '15m',
    algorithm: 'HS256',
  });

  const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: '7d',
    algorithm: 'HS256',
  });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  return { accessToken, refreshToken };
};

const createLeadForEventAuthUser = async ({ email, name, action, source, eventTitle }) => {
  const firstName =
    String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)[0] || email.split('@')[0];

  await Enquiry.create({
    firstName,
    lastName: '',
    email,
    phoneNumber: 'Not Provided',
    message: `Event auth lead created from ${source || 'event_flow'} for ${action || 'continue'}${eventTitle ? `: ${eventTitle}` : ''}.`,
  });
};

const sendEmailOtpMessage = async ({ email, otp, name, action, source, eventTitle }) => {
  const otpExpiryMs = getOtpExpiryMs(source);
  await sendEmail(
    email,
    'Your Workleisure OTP',
    'email_otp_login',
    {
      name: name || email.split('@')[0],
      otp,
      otpExpiryMinutes: Math.floor(otpExpiryMs / 60000),
      otpExpiryLabel:
        otpExpiryMs === 60 * 1000 ? '1 minute' : `${Math.floor(otpExpiryMs / 60000)} minutes`,
      action: action || 'continue',
      source: source || 'signin',
      eventTitle: eventTitle || '',
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    },
    { isTransactional: true },
  );
};

const sendOtpConfirmationMessage = async ({ user, action, source, eventTitle, isNewUser }) => {
  await sendEmail(
    user.email,
    'Workleisure Sign-In Confirmed',
    'email_otp_confirmation',
    {
      name: user.name || user.email.split('@')[0],
      action: action || 'continue',
      source: source || 'signin',
      eventTitle: eventTitle || '',
      isNewUser,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    },
    { isTransactional: true },
  );
};

exports.sendOtp = asyncErrorHandler(async (req, res) => {
  const { contact_no } = req.body;

  const missingFields = checkRequiredFields(req.body, ['contact_no']);
  if (missingFields.length > 0) {
    return error(res, 400, `Missing required fields: ${missingFields.join(', ')}`);
  }

  const contactNoStr = contact_no.toString().trim();

  const user = await User.findOne({
    contact_no: contactNoStr,
  });

  if (!user) {
    return error(res, 404, 'User not found with this contact number');
  }

  if (user.isVerified !== true) {
    return error(res, 401, 'Account not verified. Please verify your email first.', {
      debug: {
        isVerified: user.isVerified,
        isVerifiedType: typeof user.isVerified,
      },
    });
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const otpExpiry = new Date(Date.now() + OTP_EXPIRY_MS);

  // TEMPORARY: Log OTP to console for login assistance
  console.log(`[DEBUG OTP] SMS OTP for ${contactNoStr}: ${otp}`);

  user.otp = otp;
  user.otpExpiry = otpExpiry;
  await user.save();

  success(res, 200, 'OTP sent successfully');
});
exports.verifyOtp = asyncErrorHandler(async (req, res) => {
  const { contact_no, otp } = req.body;

  const missingFields = checkRequiredFields(req.body, ['contact_no', 'otp']);
  if (missingFields.length > 0) {
    return error(res, 400, `Missing required fields: ${missingFields.join(', ')}`);
  }

  const contactNoStr = contact_no.toString().trim();

  const user = await User.findOne({
    contact_no: contactNoStr,
    otpExpiry: { $gt: Date.now() },
  });

  if (!user) {
    return error(res, 401, 'Invalid OTP or OTP expired');
  }

  if (user.otp !== otp.toString().trim()) {
    return error(res, 401, 'Invalid OTP');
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
    expiresIn: '15m',
    algorithm: 'HS256',
  });

  const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: '7d',
    algorithm: 'HS256',
  });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  const responseData = {
    id: user._id,
    name: user.name,
    email: user.email,
    contact_no: user.contact_no,
    role: user.role,
    isNewUser: user.isNewUser,
  };

  success(res, 200, 'Login successful', {
    accessToken: accessToken,
    refreshToken: refreshToken,
    user: responseData,
  });
});

exports.sendEmailOtp = asyncErrorHandler(async (req, res) => {
  const { email, name, action, source, eventTitle } = req.body;
  const otpExpiryMs = getOtpExpiryMs(source);

  const missingFields = checkRequiredFields(req.body, ['email']);
  if (missingFields.length > 0) {
    return error(res, 400, `Missing required fields: ${missingFields.join(', ')}`);
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return error(res, 400, 'Please provide a valid email address');
  }

  // Block disposable/temporary email addresses before any OTP or email sending
  const { isDisposableEmail } = require('../utils/emailValidator');
  if (isDisposableEmail(normalizedEmail)) {
    return error(
      res,
      400,
      'Disposable or temporary email addresses are not allowed. Please use a permanent email.',
    );
  }

  // Check if user is blocked or if it's a non-professional email
  const existingUser = await User.findOne({ email: normalizedEmail }).select('role isBlocked');
  if (existingUser) {
    if (existingUser.isBlocked) {
      return error(res, 403, 'This account is blocked. Please contact support.');
    }
  }

  // Check for existing OTP session for rate limiting
  let session = await OtpSession.findOne({ email: normalizedEmail });
  if (session && session.isRateLimited()) {
    return error(res, 429, 'Please wait 60 seconds before requesting a new OTP');
  }

  const otp = buildOtp();
  const expiresAt = new Date(Date.now() + otpExpiryMs);

  try {
    await sendEmailOtpMessage({
      email: normalizedEmail,
      otp,
      name: name || normalizedEmail.split('@')[0],
      action,
      source,
      eventTitle,
    });
  } catch (emailErr) {
    logger.error('Failed to send OTP email to %s: %O', normalizedEmail, emailErr);
    return error(res, 500, 'Unable to send OTP email. Please try again later.');
  }

  if (session) {
    // Update existing session (Pre-save hook handles attempts reset and lastSentAt)
    session.otp = otp;
    session.expiresAt = expiresAt;
    session.metadata = { action, source, eventTitle, name };
    await session.save();
  } else {
    // Create new session
    session = await OtpSession.create({
      email: normalizedEmail,
      otp,
      expiresAt,
      metadata: { action, source, eventTitle, name },
    });
  }

  return success(res, 200, 'OTP sent successfully to your email', {
    email: normalizedEmail,
    isNewUser: !existingUser,
  });
});

exports.verifyEmailOtpAndLogin = asyncErrorHandler(async (req, res) => {
  const { email, otp } = req.body;

  const missingFields = checkRequiredFields(req.body, ['email', 'otp']);
  if (missingFields.length > 0) {
    return error(res, 400, `Missing required fields: ${missingFields.join(', ')}`);
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedOtp = String(otp).trim();

  // Find the OTP session
  const session = await OtpSession.findOne({ email: normalizedEmail });

  if (!session) {
    return error(res, 401, 'Invalid OTP or OTP expired');
  }

  // Use the model method for verification logic (attempts, expiry, master otp)
  const verification = session.verifyOtp(normalizedOtp);

  if (!verification.success) {
    if (verification.shouldDelete) {
      await session.deleteOne();
    } else {
      await session.save();
    }
    return error(res, 401, verification.message);
  }

  // OTP is valid - Now find or create the user
  let user = await User.findOne({ email: normalizedEmail });
  let wasNewUser = false;

  if (!user) {
    // Create new professional user
    wasNewUser = true;
    const { name, action, source, eventTitle } = session.metadata || {};
    const randomPassword = crypto.randomBytes(16).toString('hex');
    const hashedPassword = await bcrypt.hash(randomPassword, 10);
    const derivedName = String(name || normalizedEmail.split('@')[0]).trim();

    user = await User.create({
      name: derivedName || 'Workleisure User',
      email: normalizedEmail,
      password: hashedPassword,
      passwordSetByUser: false,
      role: 'professional',
      isVerified: true,
      isNewUser: true,
      isLead: true,
      leadSource: source || 'Email OTP',
    });

    // Create a lead/enquiry entry for record keeping
    await createLeadForEventAuthUser({
      email: normalizedEmail,
      name: user.name,
      action,
      source,
      eventTitle,
    });
  } else {
    // Existing user - ensure verified
    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
    }
  }

  // Success - Cleanup session and generate tokens
  // const metadata = session.metadata || {};
  await session.deleteOne();

  const { accessToken, refreshToken } = await createTokensForUser(user);

  // Send confirmation email asynchronously
  // sendOtpConfirmationMessage({
  //   user,
  //   action: metadata.action,
  //   source: metadata.source,
  //   eventTitle: metadata.eventTitle,
  //   isNewUser: wasNewUser,
  // }).catch((err) => console.error('Error sending confirmation email:', err));

  return success(res, 200, 'Email verified successfully. Login successful.', {
    accessToken,
    refreshToken,
    user: buildAuthResponse(user),
  });
});
