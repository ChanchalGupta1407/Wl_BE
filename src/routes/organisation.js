const express = require('express');
const organisationController = require('../controllers/organisation');

const router = express.Router();

router.post('/organisations', organisationController.createOrganisation);

// Employee management routes
router.post('/organisations/:organisationId/employees/invite', organisationController.inviteEmployee);
router.get('/organisations/:organisationId/employees', organisationController.getOrganisationEmployees);
router.put(
  '/organisations/:organisationId/employees/:employeeId',
  organisationController.updateOrganisationEmployee,
);
router.delete(
  '/organisations/:organisationId/employees/:employeeId',
  organisationController.removeOrganisationEmployee,
);

// Attendance routes
router.post('/organisations/:organisationId/bookings/:bookingId/clock-in', organisationController.clockIn);
router.post('/organisations/:organisationId/bookings/:bookingId/clock-out', organisationController.clockOut);
router.get('/organisations/:organisationId/attendance', organisationController.getOrganisationAttendance);

module.exports = router;
