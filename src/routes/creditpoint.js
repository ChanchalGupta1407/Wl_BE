const express = require("express");
const router = express.Router();
const {
  addCreditPoint,
  getUserCreditPoints,
} = require("../controllers/creditpoint");

router.post("/add-credit", addCreditPoint);
router.get("/creditpoints/:userId", getUserCreditPoints);

module.exports = router;
