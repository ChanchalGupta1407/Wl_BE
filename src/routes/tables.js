const express = require('express');
const router = express.Router();
const { addData, getAllTables, getTableById, updateTableById, deleteTableById } = require("../controllers/tables");

router.post("/tables", addData);
router.get("/tables", getAllTables);
router.get("/tables/:id", getTableById);
router.put("/tables/:id", updateTableById);
router.delete("/tables/:id", deleteTableById);


module.exports = router;