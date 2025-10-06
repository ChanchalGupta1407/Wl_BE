const express = require('express');
const paymentController = require('../controllers/paymentController');

const router = express.Router();

// Get transaction history for authenticated user
router.get('/transactions', paymentController.getTransactionHistory);

// Create a new payment order
router.post('/create-order', paymentController.createPaymentBooking);

// Verify payment and update transaction status
router.post('/verify-payment', paymentController.verifyPayment);

// Process refund
router.post('/refund', paymentController.processRefund);

module.exports = router;
