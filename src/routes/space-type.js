const express = require("express");
const router = express.Router();
const { addSpacetype, getSpacetypes, updateSpacetype, deleteSpacetype, getSpacetypesByRestaurantId, chooseSpacetypesForRestaurant } = require("../controllers/space-type");
const auth = require("../middlewares/auth");

router.post("/spacetypes",auth, addSpacetype);
router.get("/spacetypes", getSpacetypes);
router.get("/restaurants/:restaurantId/spacetypes", getSpacetypesByRestaurantId);
router.put("/restaurants/:restaurantId/spacetypes/select", chooseSpacetypesForRestaurant);
router.put("/spacetypes/:id", auth, updateSpacetype);
router.delete("/spacetypes/:id", auth, deleteSpacetype);




module.exports = router;