const express = require("express");
const menuController = require("../controllers/Menu");

const router = express.Router();

// Create a new menu item
router.post("/menu", menuController.createMenuItem);

// Get all menu items (or by entity)
router.get("/menu", menuController.getMenuItems);

// Get a single menu item by ID
router.get("/menu/:id", menuController.getMenuItemById);

// Update a menu item
router.put("/menu/:id", menuController.updateMenuItem);

// Delete a menu item
router.delete("/menu/:id", menuController.deleteMenuItem);

module.exports = router;
