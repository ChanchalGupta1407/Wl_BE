const express = require('express');
const router = express.Router();
const adminAuth = require('../middlewares/adminAuth');
const {
  getAllOrganisations,
  getPendingOrganisations,
  verifyOrganisation,
  deleteOrganisation,
  adminCreateOrganisation,
  getOrganisationById,
  adminAddEmployeeToOrganisation,
} = require('../controllers/organisation');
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

router.use(adminAuth.isAdmin);

// Organisation management
router.post('/organisations', adminCreateOrganisation);
router.get('/organisations', getAllOrganisations);
router.get('/organisations/pending', getPendingOrganisations);
router.get('/organisations/:organisationId', getOrganisationById);
router.put('/organisations/:organisationId/verify', verifyOrganisation);
router.delete('/organisations/:organisationId', deleteOrganisation);

// Employee management
router.post('/organisations/employees', adminAddEmployeeToOrganisation);

// Audit management
router.get('/audits', getAllAudits);
router.get('/audits/:entityId', getAuditById);
router.put('/audits/amenity/:entityId/:amenityId/approve', approveAmenityAudit);
router.put('/audits/amenity/:entityId/:amenityId/reject', rejectAmenityAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/approve', approveSpaceTypeAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/reject', rejectSpaceTypeAudit);
router.put('/audits/gst/:entityId/approve', approveGstAudit);
router.put('/audits/gst/:entityId/reject', rejectGstAudit);

module.exports = router;
