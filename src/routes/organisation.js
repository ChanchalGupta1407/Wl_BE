const express = require('express');
const organisationController = require('../controllers/organisation');

const router = express.Router();

router.post('/', organisationController.createOrganisation);
router.get('/my-organisation', organisationController.getMyOrganisation);
router.put('/:organisationId/profile', organisationController.updateOrganisationProfile);

// Employee management routes
router.post('/:organisationId/employees/invite', organisationController.inviteEmployee);
router.get('/:organisationId/employees', organisationController.getOrganisationEmployees);
router.put(
  '/:organisationId/employees/:employeeId',
  organisationController.updateOrganisationEmployee,
);
router.delete(
  '/:organisationId/employees/:employeeId',
  organisationController.removeOrganisationEmployee,
);

// Attendance routes
router.post('/:organisationId/bookings/:bookingId/clock-in', organisationController.clockIn);
router.post('/:organisationId/bookings/:bookingId/clock-out', organisationController.clockOut);
router.get('/:organisationId/attendance', organisationController.getOrganisationAttendance);

router.get(
  '/:organisationId/dashboard-stats',
  organisationController.getOrganisationDashboardStats,
);

module.exports = router;
