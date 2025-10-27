const express = require('express');
const router = express.Router();
const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');
const {
  addTables,
  getTablesByEntity,
  deleteTableById,
  getTableByNumber,
  updateTableForRestaurant,
} = require('../controllers/tables');

// Reusable validators
// Using validateEntityId directly from validators
const validateTableId = validateObjectId('tableId', 'Invalid Table ID');

// Add new tables
router.post(
  '/tables',
  [
    validateRequiredFields(['tables']),
    (req, res, next) => {
      // Move entity_id from user to params for validation
      if (req.user && req.user.entity_id) {
        req.params.entityId = req.user.entity_id;
      }
      next();
    },
     validateEntityId('entityId', 'Entity')
  ],
  addTables
);

// Search for tables
router.get('/tables/search', getTableByNumber);

// Get tables by restaurant
router.get('/tables/:entityId', validateEntityId('entityId', 'Entity'), getTablesByEntity);

// Update or delete a specific table
router
  .route('/tables/:tableId')
  .put(validateTableId, updateTableForRestaurant)
  .delete(validateTableId, deleteTableById);

module.exports = router;
