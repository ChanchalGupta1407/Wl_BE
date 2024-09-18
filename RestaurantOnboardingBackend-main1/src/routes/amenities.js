const express = require("express");
const router = express.Router();
const { addAmenities, getAmenities, getAmenity } = require("../controllers/Amenity");

router.post("/amenities", addAmenities);
router.get("/amenities", getAmenities);
router.get("/amenities/:id", getAmenity);

module.exports = router;