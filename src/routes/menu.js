const express = require('express');
const router = express.Router();
const { validateObjectId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem,
  bulkCreateMenuItems,
  uploadAndExtractMenu,
  toggleAvailability,
  generateItemDescription,
  generateItemImage,
  aiCategorizeItems,
  bulkUpdateCategory,
  checkDuplicates,
  bulkDeleteMenuItems,
} = require('../controllers/Menu');

/**
 * @swagger
 * tags:
 *   name: Menu
 *   description: API for managing entity menu items
 */

// NOTE: Public endpoints (getMenuByEntity, getBuyingCategories) are in menuPublic.js (before auth)

// ─── CRUD ─────────────────────────────────────────────────────────────────────

/**
 * @swagger
 * /api/menu/menuitems:
 *   post:
 *     summary: Create a menu item
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, price, category, entityId]
 *             properties:
 *               name:
 *                 type: string
 *               price:
 *                 type: number
 *               category:
 *                 type: string
 *               entityId:
 *                 type: string
 *     responses:
 *       201:
 *         description: Menu item created
 */
router.post(
  '/menuitems',
  [
    validateRequiredFields(['name', 'price', 'category', 'entityId']),
    validateObjectId('entityId', 'Invalid Entity ID'),
  ],
  createMenuItem,
);

/**
 * @swagger
 * /api/menu/menuitems:
 *   get:
 *     summary: Get menu items
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Menu items retrieved
 */
router.get('/menuitems', getMenuItems);

// ─── Extended Endpoints ───────────────────────────────────────────────────────

/**
 * @swagger
 * /api/menu/menuitems/bulk:
 *   post:
 *     summary: Bulk create menu items
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [items, entityId]
 *             properties:
 *               entityId:
 *                 type: string
 *               items:
 *                 type: array
 *                 items:
 *                   type: object
 *     responses:
 *       201:
 *         description: Items created
 */
router.post('/menuitems/bulk', validateRequiredFields(['items', 'entityId']), bulkCreateMenuItems);

/**
 * @swagger
 * /api/menu/menuitems/bulk-delete:
 *   post:
 *     summary: Bulk delete menu items
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [itemIds]
 *             properties:
 *               itemIds:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Items deleted
 */
router.post('/menuitems/bulk-delete', validateRequiredFields(['itemIds']), bulkDeleteMenuItems);

/**
 * @swagger
 * /api/menu/menuitems/bulk-update-category:
 *   put:
 *     summary: Bulk update category
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Categories updated
 */
router.put('/menuitems/bulk-update-category', bulkUpdateCategory);

/**
 * @swagger
 * /api/menu/menuitems/{id}/toggle-availability:
 *   patch:
 *     summary: Toggle availability
 *     tags: [Menu]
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
 *         description: Availability toggled
 */
router.patch('/menuitems/:id/toggle-availability', toggleAvailability);

/**
 * @swagger
 * /api/menu/upload-extract:
 *   post:
 *     summary: Upload menu for extraction
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Extracted data
 */
router.post('/menu/upload-extract', uploadAndExtractMenu);

// AI Generation Endpoints
/**
 * @swagger
 * /api/menu/generate-description:
 *   post:
 *     summary: Generate description
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Description generated
 */
router.post('/menu/generate-description', generateItemDescription);

/**
 * @swagger
 * /api/menu/generate-image:
 *   post:
 *     summary: Generate image
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Image generated
 */
router.post('/menu/generate-image', generateItemImage);

// ─── AI Categorization & Dedup ────────────────────────────────────────────────

/**
 * @swagger
 * /api/menu/menuitems/ai-categorize:
 *   post:
 *     summary: AI categorize items
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Categorization complete
 */
router.post('/menuitems/ai-categorize', aiCategorizeItems);

/**
 * @swagger
 * /api/menu/menuitems/check-duplicates:
 *   post:
 *     summary: Check duplicates
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Checked duplicates
 */
router.post('/menuitems/check-duplicates', checkDuplicates);

// ─── Parameterized Routes (Must be last) ──────────────────────────────────────

/**
 * @swagger
 * /api/menu/menuitems/{id}:
 *   get:
 *     summary: Get menu item by ID
 *     tags: [Menu]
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
 *         description: Menu item
 *   put:
 *     summary: Update menu item
 *     tags: [Menu]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, price, category]
 *             properties:
 *               name:
 *                 type: string
 *               price:
 *                 type: number
 *               category:
 *                 type: string
 *     responses:
 *       200:
 *         description: Menu item updated
 *   delete:
 *     summary: Delete menu item
 *     tags: [Menu]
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
 *         description: Menu item deleted
 */
router
  .route('/menuitems/:id')
  .get(getMenuItemById)
  .put(validateRequiredFields(['name', 'price', 'category']), updateMenuItem)
  .delete(deleteMenuItem);

module.exports = router;
