const express = require("express");
const router = express.Router();
const { addCreditPoint } = require("../controllers/creditpoint");

router.post("/add-credit", addCreditPoint);

module.exports = router;
