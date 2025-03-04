const express = require("express");
const router = express.Router();
const { addSpacetype, getSpacetypes, updateSpacetype, deleteSpacetype, getSpacetypesByEntityId, chooseSpacetypesForEntity } = require("../controllers/space-type");
const auth = require("../middlewares/auth");

router.post("/spacetypes",auth, addSpacetype);
router.get("/spacetypes", getSpacetypes);
router.get("/entity/:entityId/spacetypes", getSpacetypesByEntityId);
router.put("/entity/spacetypes/select",auth, chooseSpacetypesForEntity);
router.put("/spacetypes/:id", auth, updateSpacetype);
router.delete("/spacetypes/:id", auth, deleteSpacetype);




module.exports = router;