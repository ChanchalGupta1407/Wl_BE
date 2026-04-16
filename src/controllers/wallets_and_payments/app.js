const Razorpay = require('razorpay');

if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET)
) {
  throw new Error('FATAL ERROR: Razorpay API keys are required in production.');
}

const instance = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_dummy',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'dummy_secret',
});

module.exports = instance;
