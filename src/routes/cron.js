const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const { listCrons, triggerCron } = require('../controllers/cronController');

// All routes require admin role
router.use(authorize(['admin']));

/*
 * @swagger
 * tags:
 *   name: Cron Management
 *   description: API for managing and triggering cron jobs manually
 */

/*
 * @swagger
 * /cron:
 *   get:
 *     summary: List all available cron jobs
 *     tags: [Cron Management]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of crons
 */
router.get('/', listCrons);

/*
 * @swagger
 * /cron/trigger:
 *   post:
 *     summary: Manually trigger a cron job
 *     tags: [Cron Management]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - cronId
 *             properties:
 *               cronId:
 *                 type: string
 *                 description: ID of the cron to trigger
 *     responses:
 *       200:
 *         description: Cron triggered successfully
 *       400:
 *         description: Invalid Cron ID
 *       500:
 *         description: Internal server error
 */
router.post('/trigger', triggerCron);

module.exports = router;
