const express = require('express');
const router = express.Router();
const { createAudit, getAudits, getAuditsById } = require("../controllers/audit");


router.post("/audit", createAudit);
router.get("/audit", getAudits);
router.get('/audit/:id', getAuditsById);

module.exports = router;