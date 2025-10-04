const express = require("express");
const {
  checkout,
  getKey,
  paymentVerification,
} = require("../controllers/wallets_and_payments/payment.js");
const paymentRouter = express.Router();

paymentRouter.post("/checkout", checkout);
paymentRouter.get("/getkey", getKey);
paymentRouter.post("/paymentverification", paymentVerification);

module.exports = paymentRouter;
