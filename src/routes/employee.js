
const express = require("express");
const router = express.Router();
const {registerEmployee,getOrganisationEmployees,getEmployee,updateEmployee,updateEmployeeStatus,removeEmployee} = require('../controllers/employee')
// const { authenticateUser } = require("../middlewares/auth"); 

router.post("/employee/register", registerEmployee);
router.get("/employee/list", getOrganisationEmployees);
router.get("/employee/:employeeId", getEmployee);
router.put("/employee/:employeeId", updateEmployee);
router.put("/:employeeId/status", updateEmployeeStatus);
router.delete("/:employeeId", removeEmployee);

module.exports = router;
