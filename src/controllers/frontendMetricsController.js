const FrontendMetric = require('../models/frontendMetric');
const PerformanceConfig = require('../models/performanceConfig');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success } = require('../utils/responseHandler');
const logger = require('../utils/logger');

/**
 * @description Logs an array of Web Vitals metrics sent from the frontend
 * @route POST /api/metrics/web-vitals
 * @access Public (with rate limiting)
 */
exports.logWebVitals = asyncErrorHandler(async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length === 0) {
    return res.status(400).json({ success: false, message: 'Invalid metrics payload' });
  }

  // Cap payload size to prevent abuse on this public endpoint
  const metrics = req.body.slice(0, 50);

  const userAgent = req.headers['user-agent'] || null;
  
  // Optional: Capture authenticated user if they pass a token
  const userId = req.user ? req.user.user_id : null;

  const validMetrics = [];
  
  for (const metric of metrics) {
    const {
      name,
      value,
      rating,
      path,
      deviceMemory,
      hardwareConcurrency,
      effectiveType,
      downlink,
      rtt,
      screenWidth,
      screenHeight,
      targetElement,
      pageLoadId,
    } = metric;
    
    // Basic validation
    if (name && value !== undefined && rating && path) {
      validMetrics.push({
        name,
        value,
        rating,
        path,
        userAgent,
        userId,
        deviceMemory,
        hardwareConcurrency,
        effectiveType,
        downlink,
        rtt,
        screenWidth,
        screenHeight,
        targetElement,
        pageLoadId,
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

/**
 * @description Get the public performance configuration (excluded paths)
 * @route GET /api/metrics/web-vitals/config
 * @access Public
 */
exports.getPublicConfig = asyncErrorHandler(async (req, res) => {
  let config = await PerformanceConfig.findOne();
  if (!config) {
    config = await PerformanceConfig.create({});
  }
  
  // Convert rules to regex strings for the frontend logger
  let regexStrings = [];
  if (config.rules && config.rules.length > 0) {
    regexStrings = config.rules.map(rule => {
      if (rule.matchType === 'starts_with') return `^${rule.value}(/|$)`;
      if (rule.matchType === 'exact') return `^${rule.value}$`;
      if (rule.matchType === 'contains') return rule.value;
      if (rule.matchType === 'regex') return rule.value;
      return rule.value;
    });
  } else if (config.excludedPaths && config.excludedPaths.length > 0) {
    // Fallback for older configs
    regexStrings = config.excludedPaths;
  }

  // Only return what's necessary for the frontend to avoid exposing internal schema details
  res.status(200).json({ success: true, data: regexStrings });
});
