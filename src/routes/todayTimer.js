const express = require("express");
const router = express.Router();
const { getTodayBookingTimer } = require("../controllers/todayTimer");

router.get("/getTriggerTime", getTodayBookingTimer);

module.exports = router;
