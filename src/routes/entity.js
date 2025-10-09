const express = require('express');
const router = express.Router();
const upload = require('../middlewares/multerConfig');

const {
  addEntity,
  // getEntity,
  getEntityById,
  addRemoveAmenity,
  addRemoveSpaceType,
  updateProfile,
  updateEntityTiming,
  approveRejectEntity,
  deleteEntity,
  entityVerification,
  getAllEntitiesForAdmin,
} = require('../controllers/entity');
const { checkFeature } = require('../middlewares/subscriptionAuth');

// ------------------- Entity Management Routes ------------------- //

// Add new entity
router.post('/entities', addEntity);

// Admin: get all entities
router.get('/admin/entities', getAllEntitiesForAdmin);

// Admin: get entity by ID
router.get('/admin/entities/:id', getEntityById);

// Admin: approve or reject entity
router.put('/admin/entity/status/:entityId', approveRejectEntity);

// Admin: delete entity
router.delete('/admin/entity/:entityId', deleteEntity);

// Update entity profile (excluding amenities and spacetypes)
router.put('/entities/:id/profile', updateProfile);

// Update entity timing
router.put('/entities/:id/timing', updateEntityTiming);

// Create a new event for an entity (Pro/Enterprise feature)
// router.post('/entities/:entityId/events', checkFeature('event_listings'), createEvent);

// Add or remove amenity
router.put('/entities/:id/amenities/:amenityId', addRemoveAmenity);

// Add or remove space type
router.put('/entities/:id/spacetypes/:spaceTypeId', addRemoveSpaceType);

// Upload & verify amenities, spaceTypes, GST
router.post(
  '/entity-verification',
  upload.any(), // multer middleware for files
  entityVerification,
);

module.exports = router;
