const express = require("express");
const { addRestaurat, getRestaurants, getRestaurantById, updateRestaurantById } = require("../controllers/restaurant");
const auth = require("../middlewares/auth");
const restaurantRouter = express.Router();



restaurantRouter.post("/restaurants", addRestaurat);
restaurantRouter.get("/restaurants", getRestaurants);
restaurantRouter.get("/restaurantDetails", auth, getRestaurantById);
restaurantRouter.put("/restaurants", auth, updateRestaurantById);


module.exports = restaurantRouter;