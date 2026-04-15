const rateLimit = require('express-rate-limit');

const buildRateLimitKey = (req) => {
  return req.user?.user_id || req.user?._id || req.ip;
};

const createLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: buildRateLimitKey,
    // Disable built-in validation to stop IPv6 warnings in the console
    validate: false, 
    message: {
      success: false,
      message,
    },
  });

// ─── Auth & Email-Sending Rate Limiters ─────────────────────────────────────

/** Registration: 5 attempts per 15 minutes per IP */
const registrationLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many registration attempts. Please try again in 15 minutes.',
});

/** Login: 10 attempts per 15 minutes per IP */
const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts. Please try again in 15 minutes.',
});

/** OTP sending: 5 per 15 minutes per IP (covers both phone and email OTP) */
const otpSendLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many OTP requests. Please try again in 15 minutes.',
});

/** Password reset: 3 per 15 minutes per IP */
const passwordResetLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 3,
  message: 'Too many password reset requests. Please try again in 15 minutes.',
});

/** Resend verification: 3 per 15 minutes per IP */
const resendVerificationLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 3,
  message: 'Too many verification email requests. Please try again in 15 minutes.',
});

// ─── Event Rate Limiters ────────────────────────────────────────────────────

const eventRegistrationLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many event registration attempts. Please try again in a few minutes.',
});

const eventPaymentOrderLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  max: 8,
  message: 'Too many payment order attempts. Please try again in a few minutes.',
});

const eventPaymentVerificationLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  max: 12,
  message: 'Too many payment verification attempts. Please try again in a few minutes.',
});

module.exports = {
  registrationLimiter,
  loginLimiter,
  otpSendLimiter,
  passwordResetLimiter,
  resendVerificationLimiter,
  eventRegistrationLimiter,
  eventPaymentOrderLimiter,
  eventPaymentVerificationLimiter,
};
