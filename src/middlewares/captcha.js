const axios = require('axios');
if (typeof skipInDevelopment === 'undefined') {
  skipInDevelopment = true; // default to true if not set
}
const { validationResult, body } = require('express-validator');

// Use secret key from environment variable
const reCaptchaSecretKey = process.env.RECAPTCHA_SECRET_KEY;

const verifyRecaptcha = async (req, res, next) => {
  // Skip captcha in development support OR test environment
  if (skipInDevelopment && (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test')) {
    return next();
  }

  const recaptchaResponse = req.body['g-recaptcha-response'] || req.body.recaptchaToken;

  // Explicitly handle the frontend dev-bypass token
  if (recaptchaResponse === 'dev-bypass-token' && process.env.NODE_ENV !== 'production') {
    return next();
  }

  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }

  if (!recaptchaResponse) {
    return res.status(400).json({
      success: false,
      message: 'Please complete the reCAPTCHA verification'
    });
  }

  try {
    const verificationUrl = 'https://www.google.com/recaptcha/api/siteverify';
    const response = await axios.post(verificationUrl, null, {
      params: {
        secret: reCaptchaSecretKey,
        response: recaptchaResponse,
        remoteip: req.ip
      }
    });

    const { success, 'error-codes': errorCodes } = response.data;

    if (success) {
      next();
    } else {
      console.error('❌ reCAPTCHA verification failed:', errorCodes);
      return res.status(400).json({
        success: false,
        message: 'reCAPTCHA verification failed. Please try again.',
        errorCodes
      });
    }
  } catch (error) {
    console.error('reCAPTCHA verification error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Error verifying reCAPTCHA. Please try again.'
    });
  }
};

// Fixed validation rules - use custom validator to check for either field
const recaptchaValidationRules = [
  body()
    .custom((value, { req }) => {
      // Skip validation in development OR test environment
      if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
        return true;
      }
      const hasRecaptcha = req.body['g-recaptcha-response'] || req.body.recaptchaToken;
      if (!hasRecaptcha) {
        throw new Error('reCAPTCHA response is required');
      }
      return true;
    })
];

module.exports = {
  verifyRecaptcha,
  recaptchaValidationRules,
};
