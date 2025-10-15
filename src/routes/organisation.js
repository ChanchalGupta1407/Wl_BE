const express = require('express');
const {
  createOrganisation,
  getMyOrganisation,
  updateOrganisationProfile,
  inviteEmployee,
  getOrganisationEmployees,
  updateOrganisationEmployee,
  removeOrganisationEmployee,
  resendEmployeeVerification,
  clockIn,
  clockOut,
  getOrganisationAttendance,
  getOrganisationDashboardStats,
} = require('../controllers/organisation');

const router = express.Router();

router.post('/', createOrganisation);
router.get('/my-organisation', getMyOrganisation);
router.put('/:organisationId/profile', updateOrganisationProfile);

// Employee management routes
router.post('/:organisationId/employees/invite', inviteEmployee);
router.get('/:organisationId/employees', getOrganisationEmployees);
router.put('/:organisationId/employees/:employeeId', updateOrganisationEmployee);
router.delete('/:organisationId/employees/:employeeId', removeOrganisationEmployee);

router.post(
  '/:organisationId/employees/:employeeId/resend-verification',
  resendEmployeeVerification,
);

// Attendance routes
router.post('/:organisationId/bookings/:bookingId/clock-in', clockIn);
router.post('/:organisationId/bookings/:bookingId/clock-out', clockOut);
router.get('/:organisationId/attendance', getOrganisationAttendance);

router.get('/:organisationId/dashboard-stats', getOrganisationDashboardStats);

module.exports = router;
