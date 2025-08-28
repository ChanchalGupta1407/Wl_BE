const express = require('express');
const router = express.Router();
const {
  filterEntities,
  searchEntities,
  getEntitiesBySpaceType,
  getEntitiesByAmenity,
  getAllSpaceTypes,
  getAllAmenities
} = require('../controllers/filtering'); 


router.post("/filter", filterEntities);
router.get("/entities/search", searchEntities);
router.get("/entities/spacetype/:spacetypeId", getEntitiesBySpaceType);
router.get("/entities/amenity/:amenityId", getEntitiesByAmenity);
router.get("/spacetypes", getAllSpaceTypes);
router.get("/amenities", getAllAmenities);

module.exports = router;