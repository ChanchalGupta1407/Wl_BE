const express = require('express');
const { checkout } = require('../controllers/wallets_and_payments/paymentController.js');
const paymentRouter = express.Router();

paymentRouter.post('/checkout', checkout);
paymentRouter.get('/getkey', getkey);

module.exports = paymentRouter;