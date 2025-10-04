const express = require("express");
const referralController = require("../controllers/Referral");

const router = express.Router();

// Create a new referral
router.post("/referral", referralController.createReferral);

// Get all referrals (admin) or referrals by a specific referrer (partner)
router.get("/referral", referralController.getReferrals);

// Get a single referral by ID
router.get("/referral/:id", referralController.getReferralById);

// Update referral status (admin action)
router.put("/referral/:id", referralController.updateReferralStatus);

// Get referrer's total earnings
router.get(
  "/referral/earnings/:referrerId",
  referralController.getReferrerEarnings,
);

// Request payout (referrer action)
router.post("/referral/request-payout", referralController.requestPayout);

// Delete a referral (admin action)
router.delete("/referral/:id", referralController.deleteReferral);

module.exports = router;
