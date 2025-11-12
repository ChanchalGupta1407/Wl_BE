const express = require('express');
const router = express.Router();
const {
  createReferral,
  generateReferralCode,
  applyReferralCode,
  getReferralStats,
  getAllReferrals,
  getReferralById,
  getReferrerEarnings,
  requestPayout,
  deleteReferral,
  updateReferralStatus,
  getEntitiesByReferralPartner,
} = require('../controllers/referralController');
const { authorize } = require('../middlewares/auth');

// Public route for applying referral code during registration
router.post('/apply-code', applyReferralCode);


// Referral Partner specific routes
// router.post('/', authorize(['referral_partner', 'admin']), generateReferralCode);
router.post('/request-payout', authorize(['referral_partner']), requestPayout);
router.get('/stats', authorize(['referral_partner', 'admin']), getReferralStats);
router.get('/earnings/:referrerId', authorize(['referral_partner', 'admin']), getReferrerEarnings);
router.get('/entities', authorize(['referral_partner']), getEntitiesByReferralPartner);

// Admin specific routes
router.get('/', authorize(['admin']), getAllReferrals);
router.get('/:id', authorize(['admin']), getReferralById);
router.put('/:id/status', authorize(['admin']), updateReferralStatus);
router.delete('/:id', authorize(['admin']), deleteReferral);

module.exports = router;
