const express = require("express");
const { addRestaurat, getRestaurants, getRestaurantById, updateRestaurantById } = require("../controllers/restaurant");
const auth = require("../middlewares/auth");
const restaurantRouter = express.Router();



restaurantRouter.post("/restaurants", auth, addRestaurat);
restaurantRouter.get("/restaurants", auth, getRestaurants);
restaurantRouter.get("/restaurant/:restaurant_id", auth, getRestaurantById);
restaurantRouter.put("/restaurant/:restaurant_id", auth, updateRestaurantById);


module.exports = restaurantRouter;