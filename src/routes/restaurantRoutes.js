const express = require("express");
const { addRestaurat, getRestaurants } = require("../controllers/restaurant");
const restaurantRouter = express.Router();



restaurantRouter.post("/restaurants", addRestaurat);
restaurantRouter.get("/restaurants", getRestaurants);

module.exports = restaurantRouter;