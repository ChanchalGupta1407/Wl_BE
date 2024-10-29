const express = require('express');
const router = express.Router();
const { addTables, getTables, getTablesByRestaurant, editTableById, deleteTableById, getTableByNumber, updatsTableForRestaurat, addMultipleTablesForRest, addTableForRest } = require("../controllers/tables");
const auth = require('../middlewares/auth');


// All Tables
router.get("/tables", getTables);


// Restaurant Tables
router.post("/restaurant/tables", auth, addMultipleTablesForRest);
router.get("/restaurant/tables", auth, getTablesByRestaurant);
router.put("/restaurant/table/:tableId", auth, updatsTableForRestaurat);
router.post("/restaurant/table", auth, addTableForRest);

router.get("/tables/search", auth, getTableByNumber);
// router.put("/tables/:id", auth, editTableById);
router.delete("/restaurant/table/:tableId", auth, deleteTableById);


module.exports = router;