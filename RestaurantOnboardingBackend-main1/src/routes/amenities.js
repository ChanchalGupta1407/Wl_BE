const express = require("express");
const router = express.Router();
const { getAllAmenities, chooseAmenitiesForRestaurant, addAmenity, updateAmenityById, deleteAmenityById } = require("../controllers/Amenity");
const auth = require("../middlewares/auth");
const { adminAuth } = require("../middlewares/adminAuth");

router.get("/amenities", getAllAmenities);
router.put("/amenites/select", auth, chooseAmenitiesForRestaurant);

// admin routes
router.post("/amenities", adminAuth, addAmenity);
router.put("/amenities/:amenityId", adminAuth, updateAmenityById);
router.delete("/amenities/:amenityId", adminAuth, deleteAmenityById);


module.exports = router;