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
} = require('../controllers/Menu');

// NOTE: Public endpoints (getMenuByEntity, getBuyingCategories) are in menuPublic.js (before auth)

// ─── CRUD ─────────────────────────────────────────────────────────────────────

router.post(
  '/menuitems',
  [
    validateRequiredFields(['name', 'price', 'category', 'entityId']),
    validateObjectId('entityId', 'Invalid Entity ID'),
  ],
  createMenuItem,
);

router.get('/menuitems', getMenuItems);

// ─── Extended Endpoints ───────────────────────────────────────────────────────

// Bulk create menu items (after AI extraction review)
router.post('/menuitems/bulk', validateRequiredFields(['items', 'entityId']), bulkCreateMenuItems);

// Bulk update buying categories
router.put('/menuitems/bulk-update-category', bulkUpdateCategory);

// Toggle item availability
router.patch('/menuitems/:id/toggle-availability', toggleAvailability);

// Upload menu file for AI extraction
router.post('/menu/upload-extract', uploadAndExtractMenu);

// AI Generation Endpoints
router.post('/menu/generate-description', generateItemDescription);
router.post('/menu/generate-image', generateItemImage);

// ─── AI Categorization & Dedup ────────────────────────────────────────────────

// AI-powered WL category suggestions
router.post('/menuitems/ai-categorize', aiCategorizeItems);

// Check for duplicate items before bulk create
router.post('/menuitems/check-duplicates', checkDuplicates);

// ─── Parameterized Routes (Must be last) ──────────────────────────────────────

router
  .route('/menuitems/:id')
  .get(getMenuItemById)
  .put(validateRequiredFields(['name', 'price', 'category']), updateMenuItem)
  .delete(deleteMenuItem);

module.exports = router;
