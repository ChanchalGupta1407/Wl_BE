const express = require('express');
const { checkout, getKey } = require('../controllers/wallets_and_payments/paymentController.js');
const paymentRouter = express.Router();

paymentRouter.post('/checkout', checkout);
paymentRouter.get('/getkey', getKey);

module.exports = paymentRouter;