const express = require('express');
const {
  createPaymentOrder,
  verifyPaymentAndCreateBooking,
  getTransactionHistory,
} = require('../controllers/paymentController');

const router = express.Router();

// Create payment order (first step)
router.post('/create-payment-order', createPaymentOrder);

// Verify payment and create booking (second step)
router.post('/verify-and-create-booking', verifyPaymentAndCreateBooking);

// Get transaction history
router.get('/transactions', getTransactionHistory);

module.exports = router;
