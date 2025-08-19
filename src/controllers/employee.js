// controllers/employeeController.js
const Employee = require("../models/employee");
const Organisation = require("../models/organisation");
const mongoose = require("mongoose");

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [
      { owner: userId },
      { employees: userId }
    ]
  });
};


const checkOrganisationStatus = async (userId) => {
  const organisation = await findUserOrganisation(userId);
  if (!organisation) throw new Error("No organisation found for this user");
  if (organisation.status !== "Verified")
    throw new Error("Organisation must be verified before registering employees");
  if (organisation.owner.toString() !== userId.toString())
    throw new Error("Only organisation owner can manage employees");
  return organisation;
};

exports.registerEmployee = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = req.user.user_id;
    const organisation = await checkOrganisationStatus(userId);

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

    if (!name || !email || !password || !contact_no || !employeeId || !designation) {
      return res.status(400).json({
        success: false,
        message: "Name, email, password, contact number, employee ID, and designation are required.",
      });
    }
    if (await Employee.findOne({ email: email.toLowerCase() })) {
      return res.status(400).json({ success: false, message: "Employee with this email already exists" });
    }
    if (await Employee.findOne({ employeeId })) {
      return res.status(400).json({ success: false, message: "Employee ID already exists" });
    }
    if (await Employee.findOne({ contact_no })) {
      return res.status(400).json({ success: false, message: "Employee with this contact number already exists" });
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
      organisation: organisation._id,
      monthlyCreditPoints,
      status: "Active",
      isVerified: true
    });

    const newEmployee = await employee.save({ session });
    organisation.employees.push(newEmployee._id);
    await organisation.save({ session });

    await session.commitTransaction();
    session.endSession();

    res.status(201).json({
      success: true,
      message: "Employee registered successfully",
      body: newEmployee
    });

  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};

exports.getOrganisationEmployees = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const organisation = await checkOrganisationStatus(userId);

    const { page = 1, limit = 10, status, search, department } = req.query;
    
    // Build filter object
    const filter = { 
      organisation: organisation._id,
      status: { $ne: 'Terminated' } 
    };
    
    if (status && status !== 'all') {
      filter.status = status;
    }
    
    if (department) {
      filter.department = department;
    }
    
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } },
        { designation: { $regex: search, $options: 'i' } }
      ];
    }

    const employees = await Employee.find(filter)
      .populate('name designation employeeId')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Employee.countDocuments(filter);

    res.status(200).json({
      success: true,
      message: "Employees fetched successfully",
      body: {
        employees,
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(total / limit),
          totalEmployees: total,
          hasNext: page < Math.ceil(total / limit),
          hasPrev: page > 1
        }
      }
    });

  } catch (err) {
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};

exports.getEmployee = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { employeeId } = req.params;
    
    const organisation = await checkOrganisationStatus(userId);

    const employee = await Employee.findOne({
      _id: employeeId,
      organisation: organisation._id
    })
    .populate('name designation employeeId')
    .populate('organisation', 'companyName');

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found"
      });
    }

    res.status(200).json({
      success: true,
      message: "Employee details fetched successfully",
      body: employee
    });

  } catch (err) {
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};

exports.updateEmployee = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { employeeId } = req.params;
    
    const organisation = await checkOrganisationStatus(userId);

    // Check if employee belongs to this organisation
    const employee = await Employee.findOne({
      _id: employeeId,
      organisation: organisation._id
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found or doesn't belong to your organisation"
      });
    }

    const updateData = { ...req.body };
    
    // Remove fields that shouldn't be updated through this endpoint
    delete updateData.email;
    delete updateData.employeeId;
    delete updateData.organisation;

    const updatedEmployee = await Employee.findByIdAndUpdate(
      employeeId,
      updateData,
      { new: true, runValidators: true }
    )

    res.status(200).json({
      success: true,
      message: "Employee updated successfully",
      body: updatedEmployee
    });

  } catch (err) {
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};

exports.updateEmployeeStatus = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { employeeId } = req.params;
    const { status } = req.body;

    if (!["Active", "Inactive", "Suspended", "Terminated"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be Active, Inactive, Suspended, or Terminated"
      });
    }

    const organisation = await checkOrganisationStatus(userId);

    const employee = await Employee.findOneAndUpdate(
      { _id: employeeId, organisation: organisation._id },
      { status },
      { new: true }
    );

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found or doesn't belong to your organisation"
      });
    }

    res.status(200).json({
      success: true,
      message: `Employee status updated to ${status} successfully`,
      body: employee
    });

  } catch (err) {
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};


exports.removeEmployee = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = req.user.user_id;
    const { employeeId } = req.params;
    
    const organisation = await checkOrganisationStatus(userId);

    const employee = await Employee.findOne({
      _id: employeeId,
      organisation: organisation._id
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found or doesn't belong to your organisation"
      });
    }

    // Soft delete - set status to Terminated
    employee.status = 'Terminated';
    await employee.save({ session });

    // Remove employee from organisation's employees array
    organisation.employees.pull(employeeId);
    await organisation.save({ session });

    await session.commitTransaction();
    session.endSession();

    res.status(200).json({
      success: true,
      message: "Employee removed successfully"
    });

  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }
    console.error(err.message);
    res.status(400).json({
      success: false,
      message: err.message,
      error: err.message,
    });
  }
};
