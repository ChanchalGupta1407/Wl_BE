const express = require('express');
const { authorize } = require('../middlewares/auth');
const {
  getAllAudits,
  getAuditById,
  approveAmenityAudit,
  rejectAmenityAudit,
  approveSpaceTypeAudit,
  rejectSpaceTypeAudit,
  approveGstAudit,
  rejectGstAudit,
} = require('../controllers/adminAuditController');

const router = express.Router();

// All admin audit routes should be protected and authorized for admin role
router.use(authorize(['admin']));
router.get('/audits', getAllAudits);
router.get('/audits/:entityId', getAuditById);
router.put('/audits/amenity/:entityId/:amenityId/approve', approveAmenityAudit);
router.put('/audits/amenity/:entityId/:amenityId/reject', rejectAmenityAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/approve', approveSpaceTypeAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/reject', rejectSpaceTypeAudit);
router.put('/audits/gst/:entityId/approve', approveGstAudit);
router.put('/audits/gst/:entityId/reject', rejectGstAudit);

module.exports = router;
