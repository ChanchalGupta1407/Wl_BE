const express = require("express");
const { addRestaurat, getRestaurants, getRestaurantById } = require("../controllers/restaurant");
const restaurantRouter = express.Router();



restaurantRouter.post("/restaurants", addRestaurat);
restaurantRouter.get("/restaurants", getRestaurants);
restaurantRouter.get("/restaurants/:_id", getRestaurantById);


module.exports = restaurantRouter;