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
  getMenuByEntity,
  getBuyingCategories,
  generateItemDescription,
  generateItemImage,
} = require('../controllers/Menu');

// ─── Public Endpoints ─────────────────────────────────────────────────────────

// Get menu for a specific entity (customer-facing, grouped by category)
router.get('/menu/entity/:entityId', getMenuByEntity);

// Get available buying categories
router.get('/menu/categories', getBuyingCategories);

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

router
  .route('/menuitems/:id')
  .get(getMenuItemById)
  .put(
    validateRequiredFields(['name', 'price', 'category']),
    updateMenuItem,
  )
  .delete(deleteMenuItem);

// ─── Extended Endpoints ───────────────────────────────────────────────────────

// Bulk create menu items (after AI extraction review)
router.post(
  '/menuitems/bulk',
  validateRequiredFields(['items', 'entityId']),
  bulkCreateMenuItems,
);

// Toggle item availability
router.patch('/menuitems/:id/toggle-availability', toggleAvailability);

// Upload menu file for AI extraction
router.post('/menu/upload-extract', uploadAndExtractMenu);

// AI Generation Endpoints
router.post('/menu/generate-description', generateItemDescription);
router.post('/menu/generate-image', generateItemImage);

module.exports = router;
