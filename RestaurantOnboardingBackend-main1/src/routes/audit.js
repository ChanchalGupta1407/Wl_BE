const express = require('express');
const router = express.Router();
const { createAudit, getAllAudits, getAuditReportById } = require("../controllers/audit");


router.post("/audit", createAudit);
router.get("/audit", getAllAudits);
router.get('/audit/:id', getAuditReportById);

module.exports = router;