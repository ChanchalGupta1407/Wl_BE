const express = require("express");
const router = express.Router();
const { getAllAmenities, chooseAmenitiesForEntity, addAmenity, updateAmenityById, deleteAmenityById, getAmenitiesByEntityId, updateEntityAmenityStatus} = require("../controllers/Amenity");
const auth = require("../middlewares/auth");
const { adminAuth } = require("../middlewares/adminAuth");
const upload = require("../middlewares/fileBuffer");

router.get("/amenities", getAllAmenities);
router.put("/entity/amenities/select", auth, chooseAmenitiesForEntity);
router.get("/entity/:entityId/amenities", getAmenitiesByEntityId);

// admin routes
router.post("/amenities", upload.single("file"), addAmenity);
router.put("/amenities/:amenityId", updateAmenityById);
router.delete("/amenities/:amenityId", deleteAmenityById);
router.put("/entity/:entityId/amenities/:amenityId/status", auth , updateEntityAmenityStatus);


module.exports = router;