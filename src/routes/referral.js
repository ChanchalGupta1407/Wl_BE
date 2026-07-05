const express = require('express');
const router = express.Router();
const {
  createReferral,
  generateReferralCode,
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

/**
 * @swagger
 * tags:
 *   name: Referral
 *   description: API for managing referral partners and stats
 */

// Referral Partner specific routes
// router.post('/', authorize(['referral_partner', 'admin']), generateReferralCode);

/**
 * @swagger
 * /api/referral/request-payout:
 *   post:
 *     summary: Request a payout
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Payout requested successfully.
 */
router.post('/request-payout', authorize(['referral_partner']), requestPayout);

/**
 * @swagger
 * /api/referral/stats:
 *   get:
 *     summary: Get referral stats
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Successfully fetched stats.
 */
router.get('/stats', authorize(['referral_partner', 'admin']), getReferralStats);

/**
 * @swagger
 * /api/referral/earnings/{referrerId}:
 *   get:
 *     summary: Get referrer earnings
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: referrerId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Successfully fetched earnings.
 */
router.get('/earnings/:referrerId', authorize(['referral_partner', 'admin']), getReferrerEarnings);

/**
 * @swagger
 * /api/referral/entities:
 *   get:
 *     summary: Get entities by referral partner
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Successfully fetched entities.
 */
router.get('/entities', authorize(['referral_partner']), getEntitiesByReferralPartner);

// Admin specific routes
/**
 * @swagger
 * /api/referral:
 *   get:
 *     summary: Get all referrals (Admin)
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Successfully fetched referrals.
 */
router.get('/', authorize(['admin']), getAllReferrals);

/**
 * @swagger
 * /api/referral/{id}:
 *   get:
 *     summary: Get referral by ID (Admin)
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Successfully fetched referral.
 */
router.get('/:id', authorize(['admin']), getReferralById);

/**
 * @swagger
 * /api/referral/{id}/status:
 *   put:
 *     summary: Update referral status (Admin)
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Successfully updated status.
 */
router.put('/:id/status', authorize(['admin']), updateReferralStatus);

/**
 * @swagger
 * /api/referral/{id}:
 *   delete:
 *     summary: Delete referral (Admin)
 *     tags: [Referral]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Successfully deleted.
 */
router.delete('/:id', authorize(['admin']), deleteReferral);

module.exports = router;
