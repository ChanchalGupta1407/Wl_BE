const express = require('express');
const router = express.Router();
const {
  generateReferralCode,
  getReferralStats,
  applyReferralCode,
  getReferrerEarnings,
  requestPayout,
} = require('../controllers/Referral');

// router
//   .route('/referral')
//   .post(generateReferralCode)
//   .get(getReferralStats);

// router
//   .route('/referral/apply')
//   .post(applyReferralCode);
  
// router
//   .route('/referral/:id')
//   .get(getReferralById)
//   // .put(updateReferralStatus)
//   .delete(deleteReferral);
// // Get referrer's total earnings
// router.get('/referral/earnings', getReferrerEarnings);

// // Request payout (referrer action)
// router.post('/referral/request-payout', requestPayout);

module.exports = router;
