const express = require('express');
const router = express.Router();

const { validateObjectId, validateEntityId } = require('../middlewares/validators');

const {
  addEntity,
  getEntityById,
  addRemoveAmenity,
  addRemoveSpaceType,
  updateProfile,
  updateEntityTiming,
  approveRejectEntity,
  deleteEntity,
  entityVerification,
  getAllEntitiesForAdmin,
  generateEntityQRCode,
} = require('../controllers/entity');
const { isAdmin } = require('../middlewares/auth');

// ------------------- Entity Management Routes ------------------- //

// Add new entity (only for admins or authorized users)
router.post('/entities', addEntity);

// Reusable validator for restaurant entity IDs
const validateRestaurantId = validateEntityId('entityId', 'entity');

// Admin: get all entities
router.get('/admin/entities', getAllEntitiesForAdmin);

// Admin: get entity by ID
router.get('/admin/entities/:entityId', validateRestaurantId, getEntityById);

// Generate QR code for an entity
router.get('/entities/:entityId/qrcode', validateRestaurantId, generateEntityQRCode);

// Admin: approve or reject entity
router.put('/admin/entity/status/:entityId', validateRestaurantId, approveRejectEntity);

// Admin: delete entity
router.delete('/admin/entity/:entityId', validateRestaurantId, deleteEntity);

// Update restaurant profile (excluding amenities and spacetypes)
router.put('/entities/:entityId/profile', validateRestaurantId, updateProfile);

// Update restaurant timing
router.put('/entities/:entityId/timing', validateRestaurantId, updateEntityTiming);

// Create a new event for an entity (Pro/Enterprise feature)
// router.post('/entities/:entityId/events', validateEntityIdParam, checkFeature('event_listings'), createEvent);

// Add or remove amenity
router.put(
  '/entities/:entityId/amenities/:amenityId',
  [
    validateObjectId('entityId', 'Invalid Restaurant ID'),
    validateObjectId('amenityId', 'Invalid Amenity ID'),
  ],
  addRemoveAmenity,
);

// Add or remove space type
router.put(
  '/entities/:entityId/spacetypes/:spaceTypeId',
  [
    validateObjectId('entityId', 'Invalid Restaurant ID'),
    validateObjectId('spaceTypeId', 'Invalid Space Type ID'),
  ],
  addRemoveSpaceType,
);

// Upload & verify amenities, spaceTypes, GST
router.post(
  '/entity-verification',

  entityVerification,
);

module.exports = router;
