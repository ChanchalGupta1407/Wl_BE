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
    // Explicitly tell express-rate-limit that we know we are using req.ip as a fallback
    validate: { xForwardedForHeader: false }, 
    message: {
      success: false,
      message,
    },
  });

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
  eventRegistrationLimiter,
  eventPaymentOrderLimiter,
  eventPaymentVerificationLimiter,
};
