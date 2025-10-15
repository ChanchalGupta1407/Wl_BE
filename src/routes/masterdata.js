const express = require('express');
const {
  createMasterData,
  getMasterDataById,
  updateMasterData,
  deleteMasterData,
} = require('../controllers/masterData');

const router = express.Router();

// Create a new master data entry
router.post('/masterdata', createMasterData);

// Get a single master data entry by ID
router.get('/masterdata/:id', getMasterDataById);

// Update a master data entry
router.put('/masterdata/:id', updateMasterData);

// Delete a master data entry
router.delete('/masterdata/:id', deleteMasterData);

module.exports = router;
