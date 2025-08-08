const express = require("express");
const {
    // Menu Management
    addMenuItem,
    getMenuItem,
    getMenuItemById,
    deleteMenuItem,
    editMenuItem,
    
    // Amenity Management
    addAmenity,
    getAmenity,
    getAmenityById,
    deleteAmenity,
    editAmenity,
    
    // Space Management
    addSpace,
    getSpace,
    getSpaceById,
    deleteSpace,
    editSpace,
    
    // Entity Timing
    updateEntityTiming
} = require("../controllers/entityController");

const auth = require("../middlewares/auth"); // Assuming you have auth middleware
const router = express.Router();

router.post("/menu", auth, addMenuItem);
router.get("/menu", auth, getMenuItem);
router.get("/menu/:id", auth, getMenuItemById);
router.put("/menu/:id", auth, editMenuItem);
router.delete("/menu/:id", auth, deleteMenuItem);

// ==================== AMENITY ROUTES ====================
router.post("/amenity", auth, addAmenity);
router.get("/amenity", auth, getAmenity);
router.get("/amenity/:id", auth, getAmenityById);
router.put("/amenity/:id", auth, editAmenity);
router.delete("/amenity/:id", auth, deleteAmenity);

// ==================== SPACE ROUTES ====================
router.post("/space", auth, addSpace);
router.get("/space", auth, getSpace);
router.get("/space/:id", auth, getSpaceById);
router.put("/space/:id", auth, editSpace);
router.delete("/space/:id", auth, deleteSpace);

// ==================== ENTITY TIMING ROUTES ====================
router.put("/timing", auth, updateEntityTiming);

module.exports = router;