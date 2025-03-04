const express = require("express");
const router = express.Router();
const {
  createAudit,
  getAllAudits,
  getAuditReportByEntityId,
  getAuditVerfied,
} = require("../controllers/audit");

router.post("/audit", createAudit);
router.get("/audit", getAllAudits);
router.get("/audit/entity/:id", getAuditReportByEntityId);
router.post("/auditVerification", getAuditVerfied);

module.exports = router;
