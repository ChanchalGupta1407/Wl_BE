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

// ==================== MENU ROUTES ====================
// POST /api/restaurant/menu - Add new menu item
router.post("/menu", auth, addMenuItem);

// GET /api/restaurant/menu - Get all menu items
router.get("/menu", auth, getMenuItem);

// GET /api/restaurant/menu/:id - Get menu item by ID
router.get("/menu/:id", auth, getMenuItemById);

// PUT /api/restaurant/menu/:id - Update menu item
router.put("/menu/:id", auth, editMenuItem);

// DELETE /api/restaurant/menu/:id - Delete menu item
router.delete("/menu/:id", auth, deleteMenuItem);

// ==================== AMENITY ROUTES ====================
// POST /api/restaurant/amenity - Add new amenity
router.post("/amenity", auth, addAmenity);

// GET /api/restaurant/amenity - Get all amenities
router.get("/amenity", auth, getAmenity);

// GET /api/restaurant/amenity/:id - Get amenity by ID
router.get("/amenity/:id", auth, getAmenityById);

// PUT /api/restaurant/amenity/:id - Update amenity
router.put("/amenity/:id", auth, editAmenity);

// DELETE /api/restaurant/amenity/:id - Delete amenity
router.delete("/amenity/:id", auth, deleteAmenity);

// ==================== SPACE ROUTES ====================
// POST /api/restaurant/space - Add new space
router.post("/space", auth, addSpace);

// GET /api/restaurant/space - Get all spaces
router.get("/space", auth, getSpace);

// GET /api/restaurant/space/:id - Get space by ID
router.get("/space/:id", auth, getSpaceById);

// PUT /api/restaurant/space/:id - Update space
router.put("/space/:id", auth, editSpace);

// DELETE /api/restaurant/space/:id - Delete space
router.delete("/space/:id", auth, deleteSpace);

// ==================== ENTITY TIMING ROUTES ====================
// PUT /api/restaurant/timing - Update restaurant timings
router.put("/timing", auth, updateEntityTiming);

module.exports = router;