const FrontendMetric = require('../models/frontendMetric');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success } = require('../utils/responseHandler');
const logger = require('../utils/logger');

/**
 * @description Logs an array of Web Vitals metrics sent from the frontend
 * @route POST /api/metrics/web-vitals
 * @access Public (with rate limiting)
 */
exports.logWebVitals = asyncErrorHandler(async (req, res) => {
  const metrics = req.body;

  if (!Array.isArray(metrics) || metrics.length === 0) {
    return res.status(400).json({ success: false, message: 'Invalid metrics payload' });
  }

  const userAgent = req.headers['user-agent'] || null;
  
  // Optional: Capture authenticated user if they pass a token
  const userId = req.user ? req.user.user_id : null;

  const validMetrics = [];
  
  for (const metric of metrics) {
    const { name, value, rating, path } = metric;
    
    // Basic validation
    if (name && value !== undefined && rating && path) {
      validMetrics.push({
        name,
        value,
        rating,
        path,
        userAgent,
        userId
      });
    }
  }

  if (validMetrics.length > 0) {
    // Fire and forget insert to minimize latency impact
    FrontendMetric.insertMany(validMetrics).catch(err => {
      logger.error('Failed to insert frontend metrics: %O', err);
    });
  }

  // Always return 202 Accepted quickly
  res.status(202).json({ success: true, message: 'Metrics logged successfully' });
});
