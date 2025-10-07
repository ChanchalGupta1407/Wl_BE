const express = require('express');
const router = express.Router();
const {
  registerEmployee,
  getOrganisationEmployees,
  getEmployee,
  updateEmployee,
  updateEmployeeStatus,
  removeEmployee,
} = require('../controllers/employee');
// const { authenticateUser } = require("../middlewares/auth");

router.post('/employees/register', registerEmployee);
router.get('/employees', getOrganisationEmployees);
router.get('/employees/:employeeId', getEmployee);
router.put('/employees/:employeeId', updateEmployee);
router.put('/employees/:employeeId/status', updateEmployeeStatus);
router.delete('/employees/:employeeId', removeEmployee);

module.exports = router;
