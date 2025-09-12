const express = require('express');
const router = express.Router();
const {
  addHighlight,
  getAdminHighlights,
  getEntityHighlights,
  selectAdminHighlight,
  unselectAdminHighlight,
  updateHighlight,
  deleteHighlight,
  getOwnHighlights,
  getAvailableAdminHighlights,
  addCustomHighlight,
} = require('../controllers/keyhighlight');

// Admin routes
router.post('/admin/highlights', addHighlight); // Admin creates a global highlight
router.get('/admin/:adminId/highlights', getAdminHighlights); // Get admin's highlights

// Entity routes
router.get('/entity/:entityId/highlights', getEntityHighlights); // Get all available highlights for entity
router.get('/entity/:entityId/own-highlights', getOwnHighlights); // Get only entity's own highlights
router.get('/entity/:entityId/available-admin-highlights', getAvailableAdminHighlights); // Get admin highlights not selected yet
router.post('/entity/select-highlight', selectAdminHighlight); // Entity selects an admin highlight
router.post('/entity/unselect-highlight', unselectAdminHighlight); // Entity removes selection of an admin highlight
router.post('/entity/custom-highlights', addCustomHighlight); //Entity can create his own custom highlight

// General routes (with permission checks)
router.put('/highlights/:id', updateHighlight); // Update highlight
router.delete('/highlights/:entityId/:highlightId', deleteHighlight);; // Delete highlight

module.exports = router;