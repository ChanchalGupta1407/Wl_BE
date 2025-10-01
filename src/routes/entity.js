const express = require("express");
const router = express.Router();
const auth = require("../middlewares/auth");
const upload = require("../middlewares/multerConfig");

const { addEntity, searchEntities, getEntity, getEntityById, updateProfile, updateEntityTiming, addRemoveAmenity, addRemoveSpaceType, approveRejectEntity, deleteEntity, entityVerification, getAllEntitiesForAdmin, createEvent } = require("../controllers/entity");
const { checkFeature } = require("../middlewares/subscriptionAuth");

// ------------------- Entity Management Routes ------------------- //

// Add new entity
router.post("/entities", addEntity);

// Get entities with filters
router.get("/entities/filter", getEntity);

// Search entities
router.get("/search-entities", searchEntities);

// Admin: get all entities
router.get("/admin/entities", auth, getAllEntitiesForAdmin);

// Admin: approve or reject entity
router.put("/admin/entity/status/:entityId", auth, approveRejectEntity);

// Admin: delete entity
router.delete("/admin/entity/:entityId", auth, deleteEntity);

// Get single entity by ID
router.get("/entity/:id", getEntityById);

// Update entity profile (excluding amenities and spacetypes)
router.put("/entities/:id/profile", updateProfile);

// Update entity timing
router.put("/entities/:id/timing", updateEntityTiming);

// Create a new event for an entity (Pro/Enterprise feature)
router.post("/entities/:entityId/events", auth, checkFeature('event_listings'), createEvent);

// Add or remove amenity
router.put("/entities/:id/amenities/:amenityId", addRemoveAmenity);

// Add or remove space type
router.put("/entities/:id/spacetypes/:spaceTypeId", addRemoveSpaceType);

// Upload & verify amenities, spaceTypes, GST
router.post(
  "/entity-verification",
  upload.any(), // multer middleware for files
  entityVerification
);

module.exports = router;
