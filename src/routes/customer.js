const express = require("express");
const { getCustomer } = require("../controllers/customer");
const customerRouter = express.Router();

customerRouter.get('/customers', getCustomer);

module.exports = customerRouter;