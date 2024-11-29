const express = require('express');
const router = express.Router();
const { getSubscriptions, getSubscriptionsById, addSubscription, optForSubscription } = require("../controllers/subscription");
const auth = require("../middlewares/auth");

router.get("/subscription", getSubscriptions);
router.get("/subscription/:id", getSubscriptionsById);
router.post("/subscription", addSubscription);
router.post("/subscription/:id/opt", auth,  optForSubscription);

module.exports = router;