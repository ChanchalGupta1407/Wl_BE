const express = require("express");
const router = express.Router();
const {
  createAudit,
  getAllAudits,
  getAuditReportByRestaurantId,
  getAuditVerfied,
} = require("../controllers/audit");

router.post("/audit", createAudit);
router.get("/audit", getAllAudits);
router.get("/audit/restaurant/:id", getAuditReportByRestaurantId);
router.post("/auditVerification", getAuditVerfied);

module.exports = router;
