const express = require("express");
const router = express.Router();
const { addSpacetype, getSpacetypes, getSpacetype } = require("../controllers/space-type");

router.post("spacetype", addSpacetype);
router.get("/spacetype", getSpacetypes);
router.get("/spacetype/:id", getSpacetype);




module.exports = router;