const express = require("express");
const router = express.Router();
const {getAvailablePlans, createSubscription, getSubscriptionStatus, cancelSubscription, manuallyActivateSubscription} = require("../controllers/subscriptionController");
const { isAdmin } = require("../middlewares/adminAuth");

// @route   GET /api/v1/subscriptions/plans
// @desc    Get all available subscription plans
// @access  Public
router.get("/plans", getAvailablePlans);

// @route   POST /api/v1/subscriptions/subscribe
// @desc    Initiate a new subscription
// @access  Private
router.post("/subscribe", createSubscription);

// @route   GET /api/v1/subscriptions/status
// @desc    Get the current user/entity/org's subscription status
// @access  Private
router.get("/status", getSubscriptionStatus);

// @route   DELETE /api/v1/subscriptions/:subscriptionId/cancel
// @desc    Cancel an active subscription
// @access  Private
router.delete(
  "/:subscriptionId/cancel",
  cancelSubscription,
);

// @route   POST /api/v1/subscriptions/manual-activate
// @desc    Manually activate a subscription (Admin only)
// @access  Admin
router.post(
  "/manual-activate",
  isAdmin,
  manuallyActivateSubscription,
);

module.exports = router;
