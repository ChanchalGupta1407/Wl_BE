const express = require('express');
const router = express.Router();
const { addTables, getTables, getTablesByEntity, editTableById, deleteTableById, getTableByNumber, updatsTableForRestaurat, addMultipleTablesForRest, addTableForRest } = require("../controllers/tables");
const auth = require('../middlewares/auth');


// All Tables
router.get("/tables", getTables);


// Entity Tables
router.post("/entity/tables", auth, addMultipleTablesForRest);
router.get("/entity/tables", auth, getTablesByEntity);
router.put("/entity/table/:tableId", auth, updatsTableForRestaurat);
router.post("/entity/table", auth, addTableForRest);

router.get("/tables/search", auth, getTableByNumber);
// router.put("/tables/:id", auth, editTableById);
router.delete("/entity/table/:tableId", auth, deleteTableById);


module.exports = router;