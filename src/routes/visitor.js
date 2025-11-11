const express = require('express');
const router = express.Router();
const { getVisitorAnalytics } = require('../controllers/visitor');

/**
 * @swagger
 * tags:
 *   name: Visitor Analytics
 *   description: API for retrieving visitor analytics data
 */

/**
 * @swagger
 * /visitors/analytics:
 *   get:
 *     summary: Get visitor analytics data
 *     tags: [Visitor Analytics]
 *     description: Retrieves analytics data related to website or application visitors.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Visitor analytics data retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalVisitors: { type: number, example: 1000 }
 *                     uniqueVisitors: { type: number, example: 800 }
 *                     pageViews: { type: number, example: 5000 }
 *                     # Add more specific analytics data as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalVisitors: 1000
 *                     uniqueVisitors: 800
 *                     pageViews: 5000
 *                     bounceRate: 0.35
 *                     averageSessionDuration: "00:02:30"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/visitors/analytics', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/visitors/analytics" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/visitors/analytics', getVisitorAnalytics);

module.exports = router;
