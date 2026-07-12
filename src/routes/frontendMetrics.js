const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const frontendMetricsController = require('../controllers/frontendMetricsController');

// Dedicated rate limiter for public metrics endpoint to prevent spam/abuse
const metricsRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests per IP per minute
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many metrics requests, please slow down' },
});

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

/**
 * @swagger
 * tags:
 *   name: Web Vitals
 *   description: Endpoints for collecting frontend performance metrics
 */

// POST /api/metrics/web-vitals
/**
 * @swagger
 * /api/metrics/web-vitals:
 *   post:
 *     summary: Log Web Vitals metrics from the frontend
 *     tags: [Web Vitals]
 *     description: Receives an array of Core Web Vitals metrics (LCP, CLS, FCP, TTFB, INP) from the client and stores them. Protected by a dedicated rate limiter (60 req/min/IP).
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: array
 *             items:
 *               type: object
 *               properties:
 *                 name:
 *                   type: string
 *                   enum: [LCP, CLS, FCP, TTFB, INP]
 *                   example: LCP
 *                 value:
 *                   type: number
 *                   example: 1250
 *                 rating:
 *                   type: string
 *                   enum: [good, needs-improvement, poor]
 *                   example: good
 *                 path:
 *                   type: string
 *                   example: /workspaces
 *                 deviceMemory:
 *                   type: number
 *                   example: 8
 *                 hardwareConcurrency:
 *                   type: number
 *                   example: 4
 *                 effectiveType:
 *                   type: string
 *                   example: 4g
 *                 downlink:
 *                   type: number
 *                   example: 10
 *                 rtt:
 *                   type: number
 *                   example: 50
 *                 screenWidth:
 *                   type: number
 *                   example: 1920
 *                 screenHeight:
 *                   type: number
 *                   example: 1080
 *                 targetElement:
 *                   type: string
 *                   example: div.hero-image
 *     responses:
 *       202:
 *         description: Metrics logged successfully (fire-and-forget).
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Metrics logged successfully
 *       400:
 *         description: Invalid payload format.
 *       429:
 *         description: Too many metrics requests, rate limit exceeded.
 */
// Use optionalAuth so that we can capture user_id if they are logged in, but still allow anonymous visitors
router.post(
  '/web-vitals',
  metricsRateLimiter,
  optionalAuth,
  frontendMetricsController.logWebVitals,
);

// GET /api/metrics/web-vitals/config
router.get('/web-vitals/config', frontendMetricsController.getPublicConfig);

module.exports = router;
