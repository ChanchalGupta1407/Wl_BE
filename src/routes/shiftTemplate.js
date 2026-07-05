const express = require('express');
const router = express.Router();
const { auth } = require('../middlewares/auth');
const {
  getShiftTemplates,
  createShiftTemplate,
  deleteShiftTemplate,
} = require('../controllers/shiftTemplateController');

// All routes require authentication
router.use(auth);

/**
 * @swagger
 * tags:
 *   name: Shift Templates
 *   description: Shift template management
 */

/**
 * @swagger
 * /api/shift-templates:
 *   get:
 *     summary: Get shift templates (global and entity-specific)
 *     tags: [Shift Templates]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entityId
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of shift templates
 *   post:
 *     summary: Create a custom shift template
 *     tags: [Shift Templates]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - entityId
 *               - name
 *               - startTime
 *               - endTime
 *             properties:
 *               entityId:
 *                 type: string
 *               name:
 *                 type: string
 *               startTime:
 *                 type: string
 *                 example: "09:00"
 *               endTime:
 *                 type: string
 *                 example: "17:00"
 *     responses:
 *       201:
 *         description: Shift template created
 */
router.route('/').get(getShiftTemplates).post(createShiftTemplate);

/**
 * @swagger
 * /api/shift-templates/{id}:
 *   delete:
 *     summary: Delete a custom shift template
 *     tags: [Shift Templates]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Shift template deleted
 */
router.route('/:id').delete(deleteShiftTemplate);

module.exports = router;
