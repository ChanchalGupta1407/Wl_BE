const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const frontendMetricsController = require('../controllers/frontendMetricsController');

const optionalAuth = (req, res, next) => {
  const token = req.headers.authorization && req.headers.authorization.split(' ')[1];
  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = { user_id: decoded.user_id };
    } catch (err) {
      // Ignore invalid token, just treat as anonymous
    }
  }
  next();
};

// POST /api/metrics/web-vitals
// Use optionalAuth so that we can capture user_id if they are logged in, but still allow anonymous visitors
router.post('/web-vitals', optionalAuth, frontendMetricsController.logWebVitals);

module.exports = router;
