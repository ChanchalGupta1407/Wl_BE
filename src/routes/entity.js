const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const upload = require("../middlewares/multerConfig");

const {
  addEntity,
  getEntity,
  getEntityById,
  updateProfile,
  searchEntities,
  updateEntityTiming,
  getAllEntities,
  approveRejectEntity,
  deleteEntity,
  entityVerification, // ✅ fixed spelling
} = require("../controllers/entity");

// ------------------- Entity Management Routes ------------------- //

// Add new entity
router.post("/entities", addEntity);

// Get entities with filters
router.get("/entities/filter", getEntity);

// Search entities
router.get("/search-entities", searchEntities);

// Admin: get all entities
router.get("/admin/entities", auth, getAllEntities);

// Admin: approve or reject entity
router.put("/admin/entity/status/:entityId", auth, approveRejectEntity);

// Admin: delete entity
router.delete("/admin/entity/:entityId", auth, deleteEntity);

// Get single entity by ID
router.get("/entity/:id", getEntityById);

// Update entity profile
router.put("/entities/:id/profile", updateProfile);

// Update entity timing
router.put("/entities/:id/timing", updateEntityTiming);

// Upload & verify amenities, spaceTypes, GST
router.post(
  "/entity-verification",
  upload.any(), // multer middleware for files
  entityVerification
);

module.exports = router;
