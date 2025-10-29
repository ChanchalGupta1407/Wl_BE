const express = require('express');
const { validateMongooseId, validateEntityId } = require('../middlewares/validators');
const {
  getEntityManagerDashboardData,
  getAdminDashboardData,
  getReferralPartnerDashboardData,
  getProfessionalDashboardData,
} = require('../controllers/dashboard');
const authMiddleware = require('../middlewares/auth');

const dashboardRouter = express.Router();

// Dashboard routes with proper validation middleware
const validateVenueId = validateEntityId('entity_id', 'Invalid Restaurant ID', { from: 'user' });
const validateUserId = validateEntityId('user_id', 'Invalid User ID', { from: 'user' });

dashboardRouter.get(
  '/dashboard/entity-manager',
  authMiddleware.authorize('entity_manager'),
  validateVenueId,
  getEntityManagerDashboardData,
);

dashboardRouter.get('/dashboard/admin', authMiddleware.authorize('admin'), getAdminDashboardData);

dashboardRouter.get(
  '/dashboard/referral-partner',
  authMiddleware.authorize('referral_partner'),
  validateUserId,
  getReferralPartnerDashboardData,
);

dashboardRouter.get(
  '/dashboard/professional',
  authMiddleware.authorize('professional'),
  validateUserId,
  getProfessionalDashboardData,
);

module.exports = dashboardRouter;
