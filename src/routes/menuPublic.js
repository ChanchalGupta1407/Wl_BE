const express = require('express');
const router = express.Router();
const { getMenuByEntity, getBuyingCategories } = require('../controllers/Menu');

// ─── Public Menu Endpoints (no auth required) ────────────────────────────────

/**
 * @swagger
 * tags:
 *   name: Menu (Public)
 *   description: Public menu endpoints
 */

/**
 * @swagger
 * /api/menu/entity/{entityId}:
 *   get:
 *     summary: Get menu for a specific entity (customer-facing)
 *     tags: [Menu (Public)]
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: foodType
 *         schema:
 *           type: string
 *           enum: [veg, non-veg, egg]
 *     responses:
 *       200:
 *         description: Menu grouped by category
 */
router.get('/menu/entity/:entityId', getMenuByEntity);

/**
 * @swagger
 * /api/menu/categories:
 *   get:
 *     summary: Get available buying categories
 *     tags: [Menu (Public)]
 *     responses:
 *       200:
 *         description: List of categories
 */
router.get('/menu/categories', getBuyingCategories);

module.exports = router;
