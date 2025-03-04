const express = require("express");
const router = express.Router();
const { getAllAmenities, chooseAmenitiesForEntity, addAmenity, updateAmenityById, deleteAmenityById, getAmenitiesByEntityId } = require("../controllers/Amenity");
const auth = require("../middlewares/auth");
const { adminAuth } = require("../middlewares/adminAuth");

router.get("/amenities", getAllAmenities);
router.put("/entity/amenities/select", auth, chooseAmenitiesForEntity);
router.get("/entity/:entityId/amenities", getAmenitiesByEntityId);

// admin routes
router.post("/amenities", addAmenity);
router.put("/amenities/:amenityId", updateAmenityById);
router.delete("/amenities/:amenityId", deleteAmenityById);


module.exports = router;