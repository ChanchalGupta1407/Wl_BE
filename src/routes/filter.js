const express = require('express');
const router = express.Router();
const {
  filterEntities,
  getEntitiesBySpaceType,
  getEntitiesByAmenity,
} = require('../controllers/filtering'); 


router.get("/entities/filter", filterEntities);
router.get("/entities/spacetype/:spacetypeId", getEntitiesBySpaceType);
router.get("/entities/amenity/:amenityId", getEntitiesByAmenity);

module.exports = router;