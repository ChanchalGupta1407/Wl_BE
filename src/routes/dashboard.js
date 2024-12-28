const express = require('express');
const { getDashboardData } = require('../controllers/dashboard');
const auth = require('../middlewares/auth');
const dashboardRouter = express.Router();
dashboardRouter.get('/dashboard', auth, getDashboardData);
module.exports = dashboardRouter;