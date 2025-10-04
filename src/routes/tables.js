const express = require("express");
const router = express.Router();
const {
  addTables,
  getTables,
  getTablesByEntity,
  editTableById,
  deleteTableById,
  getTableByNumber,
  updateTableForRestaurant,
} = require("../controllers/tables");
const auth = require("../middlewares/auth");

// All Tables
router.get("/tables", getTables);

// Entity Tables
router.post("/entity/tables", auth, addTables);
router.get("/entity/tables", auth, getTablesByEntity);
router.put("/entity/tables/:tableId", auth, updateTableForRestaurant);

router.get("/tables/search", auth, getTableByNumber);
// router.put("/tables/:id", auth, editTableById);
router.delete("/entity/tables/:tableId", deleteTableById);

module.exports = router;
