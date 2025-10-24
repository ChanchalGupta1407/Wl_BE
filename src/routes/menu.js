const express = require('express');
const router = express.Router();
const { validateEntityId, validateObjectId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem
} = require('../controllers/Menu');

// Reusable validators
const validateMenuItemId = validateEntityId('id', 'Menu');

// Create a new menu item
router.post(
  '/menuitems',
  [
    validateRequiredFields(['name', 'price', 'category', 'entityId']),
    validateObjectId('entityId', 'Invalid Restaurant ID')
  ],
  createMenuItem
);

// Get all menu items (optionally filtered by entityId)
router.get('/menuitems', getMenuItems);

// Menu item routes with ID parameter
router
  .route('/menuitems/:id')
  .get(validateMenuItemId, getMenuItemById)
  .put(
    [
      validateMenuItemId,
      validateRequiredFields(['name', 'price', 'category'])
    ],
    updateMenuItem
  )
  .delete(validateMenuItemId, deleteMenuItem);

module.exports = router;
