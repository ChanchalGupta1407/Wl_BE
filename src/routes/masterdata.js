const express = require("express");
const masterDataController = require("../controllers/masterData");

const router = express.Router();

// Create a new master data entry
router.post("/masterdata", masterDataController.createMasterData);

// Get all master data entries (or by type)
router.get("/masterdata", masterDataController.getMasterData);

// Get a single master data entry by ID
router.get("/masterdata/:id", masterDataController.getMasterDataById);

// Update a master data entry
router.put("/masterdata/:id", masterDataController.updateMasterData);

// Delete a master data entry
router.delete("/masterdata/:id", masterDataController.deleteMasterData);

module.exports = router;
