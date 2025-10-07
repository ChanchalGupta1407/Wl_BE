const express = require('express');
const router = express.Router();
const { getVisitorAnalytics } = require('../controllers/visitor');

// Get visitor analytics data
router.get('/visitors/analytics', getVisitorAnalytics);

module.exports = router;
