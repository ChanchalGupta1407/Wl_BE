const express = require('express');
const router = express.Router();
const {
  getMenuByEntity,
  getBuyingCategories,
} = require('../controllers/Menu');

// ─── Public Menu Endpoints (no auth required) ────────────────────────────────

// Get menu for a specific entity (customer-facing, grouped by category)
router.get('/menu/entity/:entityId', getMenuByEntity);

// Get available buying categories
router.get('/menu/categories', getBuyingCategories);

module.exports = router;
