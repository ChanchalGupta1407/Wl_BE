const express = require("express");
const router = express.Router();
const { getAllAmenities, chooseAmenitiesForRestaurant, addAmenity, updateAmenityById, deleteAmenityById, getAmenitiesByRestaurantId } = require("../controllers/Amenity");
const auth = require("../middlewares/auth");
const { adminAuth } = require("../middlewares/adminAuth");

router.get("/amenities", getAllAmenities);
router.put("/restaurants/:restaurantId/amenities/select", chooseAmenitiesForRestaurant);
router.get("/restaurants/:restaurantId/amenities", getAmenitiesByRestaurantId);

// admin routes
router.post("/amenities", adminAuth, addAmenity);
router.put("/amenities/:amenityId", adminAuth, updateAmenityById);
router.delete("/amenities/:amenityId", adminAuth, deleteAmenityById);


module.exports = router;