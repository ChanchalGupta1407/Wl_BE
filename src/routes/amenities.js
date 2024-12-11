const express = require("express");
const router = express.Router();
const { getAllAmenities, chooseAmenitiesForRestaurant, addAmenity, updateAmenityById, deleteAmenityById, getAmenitiesByRestaurantId } = require("../controllers/Amenity");
const auth = require("../middlewares/auth");
const { adminAuth } = require("../middlewares/adminAuth");

router.get("/amenities", getAllAmenities);
router.put("/restaurants/amenities/select", auth, chooseAmenitiesForRestaurant);
router.get("/restaurants/:restaurantId/amenities", getAmenitiesByRestaurantId);

// admin routes
router.post("/amenities", addAmenity);
router.put("/amenities/:amenityId", updateAmenityById);
router.delete("/amenities/:amenityId", deleteAmenityById);


module.exports = router;