const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const { getVisitorAnalytics } = require('../controllers/visitor');

// Get visitor analytics data
router.get('/visitors/analytics', auth, getVisitorAnalytics);

module.exports = router;
