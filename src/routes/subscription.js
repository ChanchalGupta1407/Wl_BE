const express = require("express");
const router = express.Router();
const subscriptionController = require("../controllers/subscriptionController");
const auth = require("../middlewares/auth");
const { isAdmin } = require("../middlewares/adminAuth");

// @route   GET /api/v1/subscriptions/plans
// @desc    Get all available subscription plans
// @access  Public
router.get("/plans", subscriptionController.getAvailablePlans);

// @route   POST /api/v1/subscriptions/subscribe
// @desc    Initiate a new subscription
// @access  Private
router.post("/subscribe", auth, subscriptionController.createSubscription);

// @route   GET /api/v1/subscriptions/status
// @desc    Get the current user/entity/org's subscription status
// @access  Private
router.get("/status", auth, subscriptionController.getSubscriptionStatus);

// @route   DELETE /api/v1/subscriptions/:subscriptionId/cancel
// @desc    Cancel an active subscription
// @access  Private
router.delete(
  "/:subscriptionId/cancel",
  auth,
  subscriptionController.cancelSubscription,
);

// @route   POST /api/v1/subscriptions/manual-activate
// @desc    Manually activate a subscription (Admin only)
// @access  Admin
router.post(
  "/manual-activate",
  auth,
  isAdmin,
  subscriptionController.manuallyActivateSubscription,
);

module.exports = router;
