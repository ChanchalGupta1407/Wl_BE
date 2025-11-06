const express = require('express');
const router = express.Router();
const {
  getAvailablePlans,
  createSubscription,
  getSubscriptionStatus,
  cancelSubscription,
  manuallyActivateSubscription,
  changeSubscription,
  verifySubscriptionPayment,
  getPaymentHistory,
} = require('../controllers/subscriptionController');
const { auth, authorize } = require('../middlewares/auth');
const { isAdmin } = require('../middlewares/adminAuth');

// @route   POST /api/v1/subscriptions/subscribe
// @desc    Initiate a new subscription
// @access  Private
router.post('/subscribe', auth, createSubscription);

// @route   POST /api/v1/subscriptions/verify-payment
// @desc    Verify subscription payment and activate subscription
// @access  Private
router.post('/verify-payment', auth, verifySubscriptionPayment);

// @route   GET /api/v1/subscriptions/status
// @desc    Get the current user/entity/org's subscription status
// @access  Private
router.get('/status', auth, getSubscriptionStatus);

// @route   GET /api/v1/subscriptions/payments/history
// @desc    Get payment history for the authenticated user/entity/org
// @access  Private
router.get('/payments/history', auth, getPaymentHistory);

// @route   DELETE /api/v1/subscriptions/:subscriptionId/cancel
// @desc    Cancel an active subscription
// @access  Private
router.delete('/:subscriptionId/cancel', auth, cancelSubscription);

// @route   POST /api/v1/subscriptions/manual-activate
// @desc    Manually activate a subscription (Admin only)
// @access  Admin
router.post('/manual-activate', auth, isAdmin, manuallyActivateSubscription);

// @route   PUT /api/v1/subscriptions/:subscriptionId/change
// @desc    Change an active subscription
// @access  Private
router.put('/:subscriptionId/change', auth, changeSubscription);

module.exports = router;
