const express = require('express');
const router = express.Router();
const {
  addTables,
  getTables,
  getTablesByEntity,
  editTableById,
  deleteTableById,
  getTableByNumber,
  updateTableForRestaurant,
} = require('../controllers/tables');

// All Tables
router.get('/tables', getTables);

// Entity Tables
router.post('/tables', addTables);
router.get('/tables/:entity_id', getTablesByEntity);
router.put('/tables/:tableId', updateTableForRestaurant);

router.get('/tables/search', getTableByNumber);
// router.put("/tables/:id", auth, editTableById);
router.delete('/tables/:tableId', deleteTableById);

module.exports = router;
