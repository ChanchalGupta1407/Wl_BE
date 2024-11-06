const express = require('express');
const { getDashboardData } = require('../controllers/adminDashboard.controller');
const dashboardRouter = express.Router();
dashboardRouter.get('/admin/dashboard', getDashboardData);
module.exports = dashboardRouter;