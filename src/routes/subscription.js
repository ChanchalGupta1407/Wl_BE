const express = require('express');
const router = express.Router();
const { getSubscriptions, getSubscriptionsById, addSubscription } = require("../controllers/subscription");


router.get("/subscription", getSubscriptions);
router.get("/subscription/:id", getSubscriptionsById);
router.post("/subscription", addSubscription);

module.exports = router;