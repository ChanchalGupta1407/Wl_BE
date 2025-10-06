const express = require('express');
const {
  getEntityManagerDashboardData,
  getAdminDashboardData,
  getReferralPartnerDashboardData,
} = require('../controllers/dashboard');
const dashboardRouter = express.Router();

dashboardRouter.get('/dashboard/entity-manager', getEntityManagerDashboardData);
dashboardRouter.get('/dashboard/admin', getAdminDashboardData);
dashboardRouter.get('/dashboard/referral-partner', getReferralPartnerDashboardData);

module.exports = dashboardRouter;
