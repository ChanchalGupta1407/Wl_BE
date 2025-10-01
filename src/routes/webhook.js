const express = require('express');
const router = express.Router();
const paymentWebhookController = require('../controllers/paymentWebhookController');

// @route   POST /api/v1/webhooks/razorpay
// @desc    Handle incoming webhooks from Razorpay
// @access  Public (Signature is verified in the controller)
router.post('/razorpay', paymentWebhookController.handleRazorpayWebhook);

module.exports = router;
