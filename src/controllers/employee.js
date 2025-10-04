const Employee = require("../models/employee");
const Organisation = require("../models/organisation");
const mongoose = require("mongoose");
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const {
  validateRequiredFields,
  isValidObjectId,
} = require("../utils/validationHelpers");

const findOrganisationByUser = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  });
};
/**
 * @description Registers a new employee under the authenticated user's organization.
 * It performs validation for required fields and checks for existing employees by email, employee ID, and contact number.
 * @route POST /api/employees/register
 * @param {object} req - The request object containing employee details.
 * @param {object} res - The response object.
 */
exports.registerEmployee = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = req.user.user_id;
    if (!isValidObjectId(userId)) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, "Invalid User ID.");
    }
    const organisation = await findOrganisationByUser(userId);

    const {
      name,
      email,
      password,
      contact_no,
      employeeId,
      designation,
      department,
      dob,
      gender,
      address,
      workLocation,
      monthlyCreditPoints = 1000,
    } = req.body;

    const validationError = validateRequiredFields(req.body, [
      "name",
      "email",
      "password",
      "contact_no",
      "employeeId",
      "designation",
    ]);
    if (validationError) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, validationError);
    }

    if (await Employee.findOne({ email: email.toLowerCase() })) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, "Employee with this email already exists");
    }
    if (await Employee.findOne({ employeeId })) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, "Employee ID already exists");
    }
    if (await Employee.findOne({ contact_no })) {
      await session.abortTransaction();
      session.endSession();
      return error(
        res,
        400,
        "Employee with this contact number already exists",
      );
    }

    const employee = new Employee({
      name,
      email: email.toLowerCase(),
      password,
      contact_no,
      employeeId,
      designation,
      department,
      dob,
      gender,
      address,
      workLocation,
      organisationId: organisation._id,
      monthlyCreditPoints,
      status: "Active",
      isVerified: true,
    });

    const newEmployee = await employee.save({ session });
    organisation.employees.push(newEmployee._id);
    await organisation.save({ session });

    await session.commitTransaction();
    session.endSession();

    success(res, 201, "Employee registered successfully", {
      body: newEmployee,
    });
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    throw err; // Re-throw the error to be caught by asyncErrorHandler
  }
});
/**
 * @description Retrieves a paginated list of all employees belonging to the authenticated user's organization.
 * Supports filtering by status, department, and a general search query.
 * @route GET /api/employees
 * @param {object} req - The request object containing query parameters for pagination (page, limit), filtering (status, search, department).
 * @param {object} res - The response object.
 */
exports.getOrganisationEmployees = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  if (!isValidObjectId(userId)) {
    return error(res, 400, "Invalid User ID.");
  }
  const organisation = await findOrganisationByUser(userId);

  const { page = 1, limit = 10, status, search, department } = req.query;

  const filter = {
    organisationId: organisation._id,
    status: { $ne: "Terminated" },
  };

  if (status && status !== "all") filter.status = status;
  if (department) filter.department = department;
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { employeeId: { $regex: search, $options: "i" } },
      { designation: { $regex: search, $options: "i" } },
    ];
  }

  const employees = await Employee.find(filter)
    .populate("name designation employeeId")
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);

  const total = await Employee.countDocuments(filter);

  success(res, 200, "Employees fetched successfully", {
    employees,
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalEmployees: total,
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    },
  });
});
/**
 * @description Retrieves the detailed profile of a single employee belonging to the authenticated user's organization.
 * @route GET /api/employees/:employeeId
 * @param {object} req - The request object containing the employee ID in params.
 * @param {object} res - The response object.
 */
exports.getEmployee = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { employeeId } = req.params;

  if (!isValidObjectId(userId) || !isValidObjectId(employeeId)) {
    return error(res, 400, "Invalid User ID or Employee ID.");
  }

  const organisation = await findOrganisationByUser(userId);

  const employee = await Employee.findOne({
    _id: employeeId,
    organisationId: organisation._id,
  })
    .populate("name designation employeeId")
    .populate("organisationId", "companyName");

  if (!employee) {
    return error(res, 404, "Employee not found");
  }

  success(res, 200, "Employee details fetched successfully", {
    body: employee,
  });
});
/**
 * @description Updates the details of an existing employee within the authenticated user's organization.
 * Prevents direct modification of sensitive fields like email and employeeId.
 * @route PUT /api/employees/:employeeId
 * @param {object} req - The request object containing the employee ID in params and updated employee data in body.
 * @param {object} res - The response object.
 */
exports.updateEmployee = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { employeeId } = req.params;

  if (!isValidObjectId(userId) || !isValidObjectId(employeeId)) {
    return error(res, 400, "Invalid User ID or Employee ID.");
  }

  const organisation = await findOrganisationByUser(userId);

  const employee = await Employee.findOne({
    _id: employeeId,
    organisationId: organisation._id,
  });

  if (!employee) {
    return error(
      res,
      404,
      "Employee not found or doesn't belong to your organisation",
    );
  }

  const updateData = { ...req.body };
  delete updateData.email;
  delete updateData.employeeId;
  delete updateData.organisation;

  const updatedEmployee = await Employee.findByIdAndUpdate(
    employeeId,
    updateData,
    { new: true, runValidators: true },
  );

  success(res, 200, "Employee updated successfully", { body: updatedEmployee });
});
/**
 * @description Updates the status of an employee (e.g., 'Active', 'Inactive', 'Suspended', or 'Terminated') within the authenticated user's organization.
 * @route PUT /api/employees/:employeeId/status
 * @param {object} req - The request object containing the employee ID in params and the new status in body.
 * @param {object} res - The response object.
 */
exports.updateEmployeeStatus = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { employeeId } = req.params;
  const { status } = req.body;

  if (!isValidObjectId(userId) || !isValidObjectId(employeeId)) {
    return error(res, 400, "Invalid User ID or Employee ID.");
  }

  if (!["Active", "Inactive", "Suspended", "Terminated"].includes(status)) {
    return error(
      res,
      400,
      "Status must be Active, Inactive, Suspended, or Terminated",
    );
  }

  const organisation = await findOrganisationByUser(userId);

  const employee = await Employee.findOneAndUpdate(
    { _id: employeeId, organisationId: organisation._id },
    { status },
    { new: true },
  );

  if (!employee) {
    return error(
      res,
      404,
      "Employee not found or doesn't belong to your organisation",
    );
  }

  success(res, 200, `Employee status updated to ${status} successfully`, {
    body: employee,
  });
});
/**
 * @description Marks an employee's status as 'Terminated' and removes them from the organization's active employee list.
 * This is a soft delete operation, preserving the employee record but deactivating their association.
 * @route DELETE /api/employees/:employeeId
 * @param {object} req - The request object containing the employee ID in params.
 * @param {object} res - The response object.
 */
exports.removeEmployee = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = req.user.user_id;
    const { employeeId } = req.params;

    if (!isValidObjectId(userId) || !isValidObjectId(employeeId)) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, "Invalid User ID or Employee ID.");
    }

    const organisation = await findOrganisationByUser(userId);

    const employee = await Employee.findOne({
      _id: employeeId,
      organisationId: organisation._id,
    });

    if (!employee) {
      await session.abortTransaction();
      session.endSession();
      return error(
        res,
        404,
        "Employee not found or doesn't belong to your organisation",
      );
    }
    employee.status = "Terminated";
    await employee.save({ session });
    organisation.employees.pull(employeeId);
    await organisation.save({ session });

    await session.commitTransaction();
    session.endSession();

    success(res, 200, "Employee removed successfully");
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    throw err; // Re-throw the error to be caught by asyncErrorHandler
  }
});
