const express = require('express');
const {
  createOrganisation,
  getMyOrganisation,
  updateOrganisationProfile,
  inviteEmployee,
  addEmployeeToOrganisation,
  getOrganisationEmployees,
  updateOrganisationEmployee,
  removeOrganisationEmployee,
  resendEmployeeVerification,
  getOrganisationDashboardStats,
  updateEmployeeBlockStatus,
} = require('../controllers/organisation');

const router = express.Router();

router.post('/', createOrganisation);
router.get('/my-organisation', getMyOrganisation);
router.put('/:organisationId/profile', updateOrganisationProfile);

// Employee management routes
router.post('/:organisationId/employees/invite', inviteEmployee);
router
  .route('/:organisationId/employees')
  .post(addEmployeeToOrganisation)
  .get(getOrganisationEmployees);

router
  .route('/:organisationId/employees/:employeeId')
  .put(updateOrganisationEmployee)
  .delete(removeOrganisationEmployee);

  router.get('/:organisationId/dashboard-stats', getOrganisationDashboardStats);
  router.post(
    '/:organisationId/employees/:employeeId/resend-verification',
    resendEmployeeVerification,
  );
  router.put(
    '/:organisationId/employees/:employeeId/block-status',
    updateEmployeeBlockStatus,
  );
module.exports = router;
