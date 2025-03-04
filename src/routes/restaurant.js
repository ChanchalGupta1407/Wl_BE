const express = require("express");
const { addEntity, getEntity, getEntityById, updateEntityById } = require("../controllers/restaurant");
const auth = require("../middlewares/auth");
const entityRouter = express.Router();

entityRouter.post("/entity", auth, addEntity);
entityRouter.get("/entity", auth, getEntity);
entityRouter.get("/entity/:entity_id", auth, getEntityById);
entityRouter.put("/entity/:entity_id", auth, updateEntityById);

module.exports = entityRouter;