const express = require('express');
const router = express.Router();
const { addTables, getTables, getTablesByRestaurant, editTableById, deleteTableById, getTableByNumber } = require("../controllers/tables");
const auth = require('../middlewares/auth');

router.post("/restaurant/tables", auth, addTables);
router.get("/tables", getTables);
router.get("/restaurant/tables", auth, getTablesByRestaurant);

router.get("/tables/search", auth, getTableByNumber);
router.put("/tables/:id", auth, editTableById);
router.delete("/tables/:id", auth, deleteTableById);


module.exports = router;