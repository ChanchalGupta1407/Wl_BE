const express = require('express');
const router = express.Router();
const { getTodayBookingTimer } = require('../controllers/todayTimer');

/**
 * @swagger
 * tags:
 *   name: Today Timer
 *   description: API for retrieving today's booking timer information
 */

/**
 * @swagger
 * /getTriggerTime:
 *   get:
 *     summary: Get today's booking timer
 *     tags: [Today Timer]
 *     description: Retrieves the trigger time for today's bookings.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Successfully retrieved today's booking timer.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 triggerTime: { type: string, format: date-time, example: "2025-11-07T10:00:00Z" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   triggerTime: "2025-11-07T10:00:00Z"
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
 *           fetch('/api/getTriggerTime', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/getTriggerTime" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/getTriggerTime', getTodayBookingTimer);

module.exports = router;
