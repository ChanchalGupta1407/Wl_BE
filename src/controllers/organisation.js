const jwt = require('jsonwebtoken');
const crypto = require('crypto'); // Import the crypto module
const bcrypt = require('bcryptjs'); // Import bcrypt
const Organisation = require('../models/organisation');
const User = require('../models/user');
const Invitation = require('../models/invitation'); // Added for employee functions
const { sendEmail } = require('../helper/emailService');
const { validatePhoneNumber } = require('../helper/helperFunctions');
const { sendGeneralNotification } = require('../helper/notificationHelper');
const {
  NOTIFICATION_TYPES,
  NOTIFICATION_MESSAGES,
  NOTIFICATION_TITLES,
} = require('../config/notificationTypes');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Booking = require('../models/booking');
const Address = require('../models/address');
const mongoose = require('mongoose');
const { createAndQueueNotification } = require('../services/notificationService');

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  });
};

/**
 * @description Creates a new organisation.
 * @route POST /api/organisations
 * @param {object} req - The request object containing organisation details.
 * @param {object} res - The response object.
 */
const createOrganisation = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { companyName, email, contact_no } = req.body;

  const existingOrganisation = await findUserOrganisation(userId);
  if (existingOrganisation) {
    return error(res, 400, 'User is already associated with an organisation.');
  }

  const newOrganisation = new Organisation({
    companyName,
    email,
    contact_no,
    owner: userId,
  });

  await newOrganisation.save();

  // Notify organisation owner about submission
  if (newOrganisation.owner) {
    await createAndQueueNotification(
      newOrganisation.owner,
      NOTIFICATION_TYPES.GENERAL,
      'organisation_submitted',
      { companyName: newOrganisation.companyName },
      `Your Organisation "${newOrganisation.companyName}" Submitted for Review`,
      `Your organisation "${newOrganisation.companyName}" has been successfully submitted and is awaiting review.`,
      { organisationId: newOrganisation._id.toString(), url: '/dashboard' },
    );
  }

  // Notify administrators about a new organisation awaiting approval
  const admins = await User.find({ role: 'admin' }); // Assuming 'admin' role
  for (const admin of admins) {
    await createAndQueueNotification(
      admin._id,
      NOTIFICATION_TYPES.GENERAL,
      'new_organisation_for_approval',
      { companyName: newOrganisation.companyName },
      `New Organisation "${newOrganisation.companyName}" Awaiting Approval`,
      `A new organisation "${newOrganisation.companyName}" has been submitted and requires your approval.`,
      { organisationId: newOrganisation._id.toString(), url: '/dashboard' },
    );
  }

  success(res, 201, 'Organisation created successfully.', {
    body: newOrganisation,
  });
});

/**
 * @description Updates the profile of an existing organisation.
 * @route PUT /api/organisations/:organisationId/profile
 * @param {object} req - The request object containing organisation ID in params and updated data in body.
 * @param {object} res - The response object.
 */
const updateOrganisationProfile = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { organisationId } = req.params;

  const user = await User.findById(userId);

  if (!user) {
    return error(res, 404, 'User not found');
  }

  const userOrganisation = await Organisation.findById(organisationId);

  if (!userOrganisation) {
    return error(res, 404, 'Organisation not found');
  }

  if (userOrganisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Only organisation owner can update profile');
  }

  const {
    contact_no,
    companyType,
    gstNumber,
    website,
    linkedin,
    instagram,
    address,
    profileImage,
  } = req.body;

  let addressId = null;
  if (address) {
    const newAddress = await Address.findOneAndUpdate(
      { ...address },
      { ...address },
      { upsert: true, new: true },
    );
    addressId = newAddress._id;
  }

  const updateData = {
    contact_no,
    companyType,
    gstNumber,
    website,
    linkedin,
    instagram,
    address: addressId,
    profileImage,
    status: 'Pending',
  };

  const organisation = await Organisation.findByIdAndUpdate(organisationId, updateData, {
    new: true,
  });

  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }

  const token = jwt.sign({ id: organisation._id }, process.env.JWT_SECRET, {
    expiresIn: '2h',
  });

  //It is for reference only we can change in future according to our use case
  const verificationLink = `https://workleisure.in/verify-organisation/${token}`;
  await sendEmail(
    organisation.email,
    'Account Verification',
    'email_verification',
    {
      verificationLink,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    },
    { isTransactional: true },
  );

  success(res, 200, 'Organisation profile updated successfully. Verification email sent.', {
    body: organisation,
  });

  // Notify organisation owner about profile update
  if (organisation.owner) {
    await createAndQueueNotification(
      organisation.owner._id,
      NOTIFICATION_TYPES.GENERAL,
      'organisation_profile_updated',
      { companyName: organisation.companyName },
      `Organisation Profile Updated for ${organisation.companyName}`,
      `Your organisation profile for "${organisation.companyName}" has been updated. A verification email has been sent to you.`,
      { organisationId: organisation._id.toString(), url: '/dashboard' },
    );
  }
});

/**
 * @description Retrieves a list of pending organisations (for admin).
 * @route GET /api/admin/organisations/pending
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getPendingOrganisations = asyncErrorHandler(async (req, res) => {
  const { search, includeDeleted, onlyDeleted } = req.query;

  // Include only pending organisations
  const filter = {
    status: 'Pending',
  };

  // Exclude soft-deleted organisations by default, unless includeDeleted or onlyDeleted is true
  if (onlyDeleted === 'true') {
    filter.isDeleted = true;
  } else if (includeDeleted !== 'true') {
    filter.isDeleted = { $ne: true };
  }

  const options =
    includeDeleted === 'true' || onlyDeleted === 'true' ? { _includeDeleted: true } : {};

  // 🔍 Optional search by name, email, or contact number
  if (search?.trim()) {
    const searchRegex = new RegExp(search, 'i');
    filter.$or = [
      { companyName: searchRegex },
      { email: searchRegex },
      { contact_no: searchRegex },
    ];
  }

  //  Fetch data
  const pendingOrganisations = await Organisation.find(filter, null, options)
    .populate('owner', 'name email')
    .sort({ createdAt: -1 });

  success(res, 200, 'Pending organisations fetched successfully', {
    body: pendingOrganisations,
  });
});

/**
 * @description Verifies or rejects an organisation (for admin).
 * @route PUT /api/admin/organisations/:organisationId/verify
 * @param {object} req - The request object containing organisation ID in params and status/remarks in body.
 * @param {object} res - The response object.
 */
const verifyOrganisation = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const { status, remarks } = req.body;

  if (!['Verified', 'Rejected'].includes(status)) {
    return error(res, 400, "Status must be either 'Verified' or 'Rejected'");
  }

  const organisation = await Organisation.findByIdAndUpdate(
    organisationId,
    {
      status,
      verificationRemarks: remarks || null,
      verifiedAt: status === 'Verified' ? new Date() : null,
    },
    { new: true },
  ).populate('owner', 'name email');

  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }

  // Send notification to organisation owner
  if (organisation.owner) {
    let fcmTitle, fcmBody, templateName;
    if (status === 'Verified') {
      fcmTitle = `Your Organisation ${organisation.companyName} is Verified!`;
      fcmBody = `Congratulations! Your organisation "${organisation.companyName}" has been verified.`;
      templateName = 'organisation_verified';
    } else if (status === 'Rejected') {
      fcmTitle = `Your Organisation ${organisation.companyName} was Rejected`;
      fcmBody = `We regret to inform you that your organisation "${organisation.companyName}" has been rejected. Remarks: ${remarks || 'N/A'}. Please contact support for more details.`;
      templateName = 'organisation_rejected';
    }

    if (fcmTitle && fcmBody && templateName) {
      await createAndQueueNotification(
        organisation.owner._id,
        NOTIFICATION_TYPES.GENERAL, // Using GENERAL type for organisation status
        templateName,
        { companyName: organisation.companyName, status: status, remarks: remarks },
        fcmTitle,
        fcmBody,
        { organisationId: organisation._id.toString(), status: status, url: '/dashboard' },
      );
    }
  }

  success(res, 200, `Organisation ${status.toLowerCase()} successfully`, {
    body: organisation,
  });
});

/**
 * @description Retrieves a paginated list of all organisations (for admin).
 * @route GET /api/admin/organisations
 * @param {object} req - The request object containing query parameters for pagination.
 * @param {object} res - The response object.
 */
const getAllOrganisations = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, search, status, includeDeleted, onlyDeleted } = req.query;
  const filter = {};

  // Exclude soft-deleted organisations by default, unless includeDeleted or onlyDeleted is true
  if (onlyDeleted === 'true') {
    filter.isDeleted = true;
  } else if (includeDeleted !== 'true') {
    filter.isDeleted = { $ne: true };
  }

  const options =
    includeDeleted === 'true' || onlyDeleted === 'true' ? { _includeDeleted: true } : {};

  if (search) {
    filter.$or = [
      { companyName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { contact_no: { $regex: search, $options: 'i' } },
    ];
  }

  if (status) {
    filter.status = status;
  }

  const [organisations, count] = await Promise.all([
    Organisation.find(filter, null, options)
      .populate('owner', 'name email')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .exec(),
    Organisation.countDocuments(filter).setOptions(options),
  ]);

  success(res, 200, 'Organisations fetched successfully', {
    body: {
      organisations,
      pagination: {
        total: count,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
      },
    },
  });
});

/**
 * @description Retrieves a single organisation by ID.
 * @route GET /api/organisations/:organisationId (or /api/admin/organisations/:organisationId for admin)
 * @param {object} req - The request object containing organisation ID in params.
 * @param {object} res - The response object.
 */
const getOrganisationById = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const organisation = await Organisation.findById(organisationId).populate('owner', 'name email');
  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }
  success(res, 200, 'Organisation fetched successfully', { body: organisation });
});

/**
 * @description Soft deletes an organisation by setting its status to 'Deleted'.
 * @route DELETE /api/admin/organisations/:organisationId
 * @param {object} req - The request object containing organisation ID in params.
 * @param {object} res - The response object.
 */
const deleteOrganisation = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;

  // Soft delete using isDeleted flag
  const organisation = await Organisation.findByIdAndUpdate(
    organisationId,
    { isDeleted: true },
    { new: true },
  );

  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }
  success(res, 200, 'Organisation deleted successfully (soft delete applied)', {
    body: organisation,
  });
});

/**
 * @description Restores a soft-deleted organisation.
 * @route PATCH /api/admin/organisations/:organisationId/restore
 * @param {object} req - The request object containing organisation ID in params.
 * @param {object} res - The response object.
 */
const restoreOrganisation = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;

  const organisation = await Organisation.findOne({ _id: organisationId, isDeleted: true }, null, {
    _includeDeleted: true,
  });

  if (!organisation) {
    return error(res, 404, 'Deleted organisation not found');
  }

  organisation.isDeleted = false;
  await organisation.save();

  success(res, 200, 'Organisation restored successfully', { body: organisation });
});

/**
 * @description Creates a new organisation by an admin, optionally creating a new owner user.
 * @route POST /api/admin/organisations
 * @param {object} req - The request object containing organisation details and optional owner user details.
 * @param {object} res - The response object.
 */
const adminCreateOrganisation = asyncErrorHandler(async (req, res) => {
  const { companyName, email, contact_no, ownerId, ownerName, ownerEmail, ownerPassword } =
    req.body;

  let owner = ownerId;

  if (!owner && ownerName && ownerEmail && ownerPassword) {
    // Create new user if ownerId is not provided but user details are
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(ownerPassword, saltRounds);

    const newUser = new User({
      name: ownerName,
      email: ownerEmail,
      password: hashedPassword,
      role: 'organisation', // Assign 'organisation' role to the owner
      isVerified: true, // Admin-created users are verified by default
    });
    await newUser.save();
    owner = newUser._id;

    // Send credentials email to the new owner
    await sendEmail(ownerEmail, 'Your Account Credentials', 'email_account_credentials', {
      UserName: ownerName,
      email: ownerEmail,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
      password: ownerPassword,
    });
  } else if (!owner) {
    return error(
      res,
      400,
      'Invalid or missing User ID for owner. Provide ownerId or ownerName, ownerEmail, and ownerPassword.',
    );
  }

  const user = await User.findById(owner);
  if (!user) {
    return error(res, 404, 'Owner user not found.');
  }

  const newOrganisation = new Organisation({
    companyName,
    email,
    contact_no,
    owner,
    status: 'Verified',
  });

  await newOrganisation.save();

  // Update the newly created user to link to this organisation
  user.organisation = newOrganisation._id;
  await user.save();

  success(res, 201, 'Organisation created successfully by admin.', {
    body: newOrganisation,
  });
});

/**
 * @description Invites an employee to an organisation.
 * @route POST /api/organisations/:organisationId/employees/invite
 * @param {object} req - The request object containing organisation ID in params and employee details in body.
 * @param {object} res - The response object.
 */
const inviteEmployee = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const { email, role } = req.body;
  const userId = req.user.user_id;

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }

  if (organisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Only the organisation owner can invite employees.');
  }

  const existingEmployee = await User.findOne({ email, organisation: organisationId });
  if (existingEmployee) {
    return error(res, 400, 'User with this email is already in the organisation.');
  }

  const token = crypto.randomBytes(32).toString('hex');
  const invitation = new Invitation({
    organisation: organisationId,
    email,
    role: role.toLowerCase(), // Convert role to lowercase before saving
    token,
  });
  await invitation.save();

  const invitationLink = `${process.env.FRONTEND_URL}/invitations/${token}`;
  await sendEmail(email, `Invitation to Join ${organisation.companyName}`, 'email_invitation', {
    invitationLink,
    companyName: organisation.companyName,
    role,
    logo: process.env.LOGO_URL,
    roundLogo: process.env.ROUND_LOGO,
  });

  // If the invited user exists, send a push/in-app notification
  const invitedUser = await User.findOne({ email });
  if (invitedUser) {
    await createAndQueueNotification(
      invitedUser._id,
      NOTIFICATION_TYPES.INVITATION,
      'employee_invited',
      { companyName: organisation.companyName, role: role, invitationLink: invitationLink },
      `You're Invited to Join ${organisation.companyName}!`,
      `You have been invited to join ${organisation.companyName} as a ${role}.`,
      { organisationId: organisationId, invitationToken: token, role: role, url: '/dashboard' },
    );
  }

  success(res, 200, 'Invitation sent successfully.', { body: { invitationLink } });
});

/**
 * @description Responds to an employee invitation (accept or reject).
 * @route POST /api/employees/invitations/:token/respond
 * @param {object} req - The request object containing invitation token in params and response in body.
 * @param {object} res - The response object.
 */
const respondToInvitation = asyncErrorHandler(async (req, res) => {
  const { token } = req.params;
  const { response } = req.body; // 'accept' or 'reject'

  if (!['accept', 'reject'].includes(response)) {
    return error(res, 400, 'Invalid response.');
  }

  const invitation = await Invitation.findOne({ token });

  if (!invitation || invitation.status !== 'pending') {
    return error(res, 404, 'Invitation not found or already used.');
  }

  if (response === 'reject') {
    invitation.status = 'rejected';
    await invitation.save();
    return success(res, 200, 'Invitation rejected.');
  }

  // Handle 'accept' response
  const user = await User.findOne({ email: invitation.email });

  if (!user) {
    const organisation = await Organisation.findById(invitation.organisation);
    const companyName = organisation ? organisation.companyName : 'Unknown Organisation';
    return error(res, 400, 'User not found. Please register first.', {
      email: invitation.email,
      role: invitation.role,
      companyName: companyName,
    });
  }

  user.organisation = invitation.organisation;
  user.role = invitation.role;
  await user.save();

  invitation.status = 'accepted';

  await invitation.save();

  // Notify organisation owner

  const organisation = await Organisation.findById(invitation.organisation);
  const organisationOwner = organisation ? await User.findById(organisation.owner) : null;

  if (organisationOwner) {
    const notificationMessage = `${user.name} has accepted the invitation to join ${organisation.companyName}.`;

    await sendGeneralNotification(
      organisationOwner._id,
      NOTIFICATION_TYPES.INVITATION,
      NOTIFICATION_TYPES.INVITATION_ACCEPTED, // Correct templateName
      { userName: user.name, organisationName: organisation.companyName }, // Correct templateData
      NOTIFICATION_TITLES.INVITATION_ACCEPTED,
      `User ${user.name} has accepted the invitation to join ${organisation.companyName}.`,
      {
        type: NOTIFICATION_TYPES.INVITATION,
        invitedUserId: user._id.toString(),
        userName: user.name,
        companyName: organisation.companyName,
      },
      organisationOwner, // Pass the user object
    );

    // Send email notification

    await sendEmail(
      organisationOwner.email,
      `Invitation Accepted for ${organisation.companyName}`,
      'email_invitation_accepted',
      {
        userName: user.name,
        companyName: organisation.companyName,
        logo: process.env.LOGO_URL,
        roundLogo: process.env.ROUND_LOGO,
      },
    );
  }
  if (organisation) {
    organisation.employees.push(user._id);
    await organisation.save();
  }

  success(res, 200, 'Invitation accepted successfully.');
});

/**
 * @description Retrieves a paginated list of employees for a specific organisation.
 * @route GET /api/organisations/:organisationId/employees
 * @param {object} req - The request object containing organisation ID in params and query parameters for pagination/search.
 * @param {object} res - The response object.
 */
const getOrganisationEmployees = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const { page = 1, limit = 20, search, status } = req.query;
  const userId = req.user.user_id;

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  // Authorization check: Only owner or employee of the organisation can view employees
  const isOwner = organisation.owner.toString() === userId.toString();
  const isEmployee = organisation.employees.some((emp) => emp.toString() === userId.toString());

  if (!isOwner && !isEmployee) {
    return error(
      res,
      403,
      'Access denied. You are not authorized to view employees of this organisation.',
    );
  }

  const filter = { organisation: organisationId };

  // Add status filter
  if (status) {
    if (status === 'Active') {
      filter.isBlocked = false;
    } else if (status === 'Blocked') {
      filter.isBlocked = true;
    }
  }

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  const employees = await User.find(filter)
    .select(
      'name email role contact_no profile_img isVerified lastLogin designation employeeId dob workLocation monthlyCreditPoints creditPoints isBlocked createdAt',
    )
    .populate({
      path: 'workLocation',
      select: 'city state country pincode addressLine1 addressLine2 name code',
    })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .exec();

  const total = await User.countDocuments(filter);

  success(res, 200, 'Employees fetched successfully', {
    employees,
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalEmployees: total,
    },
  });
});

/**
 * @description Updates an employee's role within an organisation.
 * @route PUT /api/organisations/:organisationId/employees/:employeeId
 * @param {object} req - The request object containing organisation ID, employee ID in params and new role in body.
 * @param {object} res - The response object.
 */
const updateOrganisationEmployee = asyncErrorHandler(async (req, res) => {
  const { organisationId, employeeId } = req.params;
  const userId = req.user.user_id;

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  // Authorization check: Only the organisation owner can update employee details
  if (organisation.owner.toString() !== userId.toString()) {
    return error(
      res,
      403,
      'Access denied. Only the organisation owner can update employee details.',
    );
  }
  const allowedFields = [
    'role',
    'name',
    'contact_no',
    'profile_img',
    'designation',
    'dob',
    'workLocation',
    'monthlyCreditPoints',
    'creditPoints',
    'isVerified',
  ];

  const updates = {};
  for (const key of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(req.body, key)) {
      updates[key] = req.body[key];
    }
  }

  if (Object.keys(updates).length === 0) {
    return error(res, 400, 'No valid fields provided for update.');
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'workLocation')) {
    const workLocation = updates.workLocation;
    let workLocationId = null;
    if (typeof workLocation === 'string') {
      if (mongoose.Types.ObjectId.isValid(workLocation)) {
        workLocationId = workLocation;
      } else {
        let existing = await Address.findOne({ city: workLocation });
        if (!existing) {
          const newAddr = new Address({ city: workLocation });
          existing = await newAddr.save();
        }
        workLocationId = existing._id;
      }
    } else if (workLocation && typeof workLocation === 'object') {
      const saved = await Address.findOneAndUpdate(
        { ...workLocation },
        { ...workLocation },
        { upsert: true, new: true },
      );
      workLocationId = saved._id;
    }
    updates.workLocation = workLocationId;
  }

  const employee = await User.findOneAndUpdate(
    { _id: employeeId, organisation: organisationId },
    { $set: updates },
    { new: true, runValidators: true },
  ).select('-password');

  if (!employee) {
    return error(res, 404, 'Employee not found in this organisation.');
  }

  success(res, 200, 'Employee updated successfully', { body: employee });
});

/**
 * @description Removes an employee from an organisation.
 * @route DELETE /api/organisations/:organisationId/employees/:employeeId
 * @param {object} req - The request object containing organisation ID and employee ID in params.
 * @param {object} res - The response object.
 */
const removeOrganisationEmployee = asyncErrorHandler(async (req, res) => {
  const { organisationId, employeeId } = req.params;
  const userId = req.user.user_id;
  let organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  // Authorization check: Only the organisation owner can remove an employee
  if (organisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Access denied. Only the organisation owner can remove an employee.');
  }

  const employee = await User.findOne({ _id: employeeId, organisation: organisationId });

  if (!employee) {
    return error(res, 404, 'Employee not found in this organisation.');
  }

  employee.organisation = undefined;
  employee.role = 'employee'; // or some default role
  await employee.save();

  organisation = await Organisation.findById(organisationId);
  organisation.employees.pull(employeeId);
  await organisation.save();

  // Notify removed employee
  await createAndQueueNotification(
    employee._id,
    NOTIFICATION_TYPES.GENERAL,
    'employee_removed_self',
    { companyName: organisation.companyName },
    `You have been removed from ${organisation.companyName}`,
    `You have been removed from the organisation "${organisation.companyName}".`,
    { organisationId: organisationId, url: '/dashboard' },
  );

  // Notify organisation owner
  await createAndQueueNotification(
    organisation.owner,
    NOTIFICATION_TYPES.GENERAL,
    'employee_removed_owner',
    { employeeName: employee.name, companyName: organisation.companyName },
    `Employee ${employee.name} Removed`,
    `Employee "${employee.name}" has been removed from your organisation "${organisation.companyName}".`,
    { organisationId: organisationId, employeeId: employeeId, url: '/dashboard' },
  );

  success(res, 200, 'Employee removed successfully');
});

/**
 * @description Adds an existing user as an employee to an organisation (for admin), or creates a new employee user.
 * @route POST /api/admin/organisations/employees
 * @param {object} req - The request object containing organisation ID, and either existing user's email/role or new user's name/email/password/role.
 * @param {object} res - The response object.
 */
const addEmployeeToOrganisation = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const {
    email,
    role,
    name,
    employeePassword,
    designation,
    employeeId,
    dob,
    contact_no, // Ensure contact_no is destructured
    address: addressObject, // Renamed to avoid conflict with string 'address'
    workLocation,
    monthlyCreditPoints,
    status, // This status is for the employee, not the organisation
  } = req.body;
  const userId = req.user.user_id; // Authenticated user

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  // Authorization check: Only the organisation owner can add employees
  if (organisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Only the organisation owner can add employees.');
  }

  if (contact_no) {
    if (!validatePhoneNumber(contact_no)) {
      return error(res, 400, 'Invalid phone number. Please enter a valid 10-digit mobile number.');
    }
  }

  // Check for duplicate employeeId early
  if (employeeId) {
    const existingEmployee = await User.findOne({ employeeId })
      .select('name email organisation')
      .populate('organisation', 'companyName');

    if (existingEmployee) {
      const orgName = existingEmployee.organisation
        ? existingEmployee.organisation.companyName
        : 'another organisation';
      return error(res, 400, {
        message: 'Employee ID already exists . Please choose a different one.',
        details: {
          existingEmployee: {
            name: existingEmployee.name,
            email: existingEmployee.email,
            organisation: orgName,
          },
          suggestions: [
            `${employeeId}-${Date.now().toString().slice(-4)}`,
            `${employeeId}-${Math.random().toString(36).slice(-4).toUpperCase()}`,
          ],
        },
      });
    }
  }

  let user = null;
  let savedAddressId = null; // To store the ObjectId of the new Address

  // Handle address creation/linking
  if (addressObject) {
    const addressData =
      typeof addressObject === 'string' ? { street: addressObject } : addressObject;
    const newAddress = new Address(addressData);
    const savedAddress = await newAddress.save();
    savedAddressId = savedAddress._id;
  }

  // Handle workLocation (convert city name to Address ObjectId)
  let workLocationId = null;
  if (workLocation) {
    let existingAddress = await Address.findOne({ city: workLocation });
    if (existingAddress) {
      workLocationId = existingAddress._id;
    } else {
      const newWorkAddress = new Address({ city: workLocation });
      const savedWorkAddress = await newWorkAddress.save();
      workLocationId = savedWorkAddress._id;
    }
  }

  if (email) {
    user = await User.findOne({ email });
  }

  if (!user) {
    if (!name) {
      return error(res, 400, 'Employee name is required to create a new employee.');
    }
    // Automatically create new user if not found and name is provided
    const generatedPassword = crypto.randomBytes(8).toString('hex');
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(generatedPassword, saltRounds);

    // Generate employeeId if not provided or ensure uniqueness
    let finalEmployeeId = employeeId;
    if (!finalEmployeeId) {
      // Generate a unique employeeId, e.g., using a timestamp and a short random string
      finalEmployeeId = `EMP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    } else {
      // If employeeId is provided, check for uniqueness
      const existingEmployee = await User.findOne({ employeeId: finalEmployeeId });
      if (existingEmployee) {
        return error(
          res,
          400,
          `Employee ID '${finalEmployeeId}' already exists. Please provide a unique ID or leave it blank to auto-generate.`,
        );
      }
    }

    const newEmployeeUser = new User({
      name: name,
      email: email,
      password: hashedPassword,
      role: role || 'employee',
      isVerified: true,
      contact_no: contact_no,
      designation: designation,
      employeeId: finalEmployeeId, // Assign the generated or validated employeeId
      dob: dob,
      address: savedAddressId, // Link the Address ObjectId
      workLocation: workLocationId,
      monthlyCreditPoints: monthlyCreditPoints,
      status: status,
    });
    await newEmployeeUser.save();
    user = newEmployeeUser;

    // Send welcome email with generated password
    await sendEmail(email, 'Welcome to Workleisure!', 'email_account_credentials', {
      userName: name,
      email: email,
      password: generatedPassword,
      loginLink: `${process.env.FRONTEND_URL}signin`,
      companyName: organisation.companyName,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    });
  }

  if (!user) {
    return error(
      res,
      404,
      'User not found. Please provide details to create a new employee or a valid email for an existing one.',
    );
  }

  if (user.organisation && user.organisation.toString() === organisationId) {
    return error(res, 400, 'User is already part of this organisation.');
  }

  if (user.organisation) {
    return error(res, 400, 'User is already part of another organisation.');
  }

  // Update user fields before saving
  user.organisation = organisationId;
  user.role = role || 'employee';
  user.designation = designation;
  user.employeeId = employeeId;
  user.dob = dob;
  user.contact_no = contact_no;
  user.address = savedAddressId; // Link the Address ObjectId
  user.workLocation = workLocationId;
  user.monthlyCreditPoints = monthlyCreditPoints;
  user.status = status;
  await user.save();

  organisation.employees.push(user._id);
  await organisation.save();

  // Notify added employee
  await createAndQueueNotification(
    user._id,
    NOTIFICATION_TYPES.GENERAL,
    'employee_added_self',
    { companyName: organisation.companyName, role: user.role },
    `You have been added to ${organisation.companyName}!`,
    `You have been added to the organisation "${organisation.companyName}" as a ${user.role}.`,
    { organisationId: organisationId, url: '/dashboard' },
  );

  const populatedUser = await User.findById(user._id).populate('address');

  success(res, 200, 'Employee added to organisation successfully.', { body: populatedUser });
});

const clockIn = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.user_id;

  const booking = await Booking.findById(bookingId);

  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  if (booking.user_id.toString() !== userId.toString()) {
    return error(res, 403, 'You are not authorized to clock in for this booking.');
  }

  if (booking.clockInTime) {
    return error(res, 400, 'You have already clocked in for this booking.');
  }

  booking.clockInTime = new Date();
  await booking.save();

  success(res, 200, 'Clocked in successfully.', { body: booking });
});

const clockOut = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.user_id;

  const booking = await Booking.findById(bookingId);

  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  if (booking.user_id.toString() !== userId.toString()) {
    return error(res, 403, 'You are not authorized to clock out for this booking.');
  }

  if (!booking.clockInTime) {
    return error(res, 400, 'You have not clocked in for this booking.');
  }

  if (booking.clockOutTime) {
    return error(res, 400, 'You have already clocked out for this booking.');
  }

  booking.clockOutTime = new Date();
  await booking.save();

  success(res, 200, 'Clocked out successfully.', { body: booking });
});

const getOrganisationAttendance = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const { page = 1, limit = 10, search } = req.query;

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found');
  }

  // Find all employees of the organisation
  const employees = organisation.employees;

  const filter = { user_id: { $in: employees } };
  if (search) {
    // Add search functionality if needed
  }

  const attendance = await Booking.find(filter)
    .populate('user_id', 'name email')
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .exec();

  const total = await Booking.countDocuments(filter);

  success(res, 200, 'Attendance fetched successfully', {
    attendance,
    pagination: {
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalRecords: total,
    },
  });
});

/**
 * @description Retrieves the organisation associated with the currently logged-in user.
 * @route GET /api/organisations/my-organisation
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const getOrganisationDashboardStats = asyncErrorHandler(async (req, res) => {
  const { organisationId } = req.params;
  const userId = req.user.user_id;

  const organisation = await Organisation.findById(organisationId);

  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  // Check if the user is the owner or an employee of the organisation
  const isOwner = organisation.owner.toString() === userId.toString();
  const isEmployee = organisation.employees.some((emp) => emp.toString() === userId.toString());

  if (!isOwner && !isEmployee) {
    return error(res, 403, "You are not authorized to view this organisation's dashboard stats.");
  }

  // Fetch statistics
  const totalEmployees = await User.countDocuments({ organisation: organisationId });

  const totalBookings = await Booking.countDocuments({ organisation: organisationId });
  const activeBookings = await Booking.countDocuments({
    organisation: organisationId,
    booking_status: 'CONFIRMED',
  });
  const completedBookings = await Booking.countDocuments({
    organisation: organisationId,
    booking_status: 'COMPLETED',
  });
  const cancelledBookings = await Booking.countDocuments({
    organisation: organisationId,
    booking_status: 'CANCELLED',
  });

  const totalRevenueResult = await Booking.aggregate([
    { $match: { organisation: organisationId, booking_status: 'COMPLETED' } },
    { $group: { _id: null, total: { $sum: '$totalAmount' } } },
  ]);

  const totalRevenue = totalRevenueResult.length > 0 ? totalRevenueResult[0].total : 0;

  success(res, 200, 'Organisation dashboard stats fetched successfully', {
    body: {
      totalEmployees,
      totalBookings,
      activeBookings,
      completedBookings,
      cancelledBookings,
      totalRevenue,
    },
  });
});

const getMyOrganisation = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  const organisation = await findUserOrganisation(userId);
  if (!organisation) {
    return error(res, 404, 'No organisation found for this user.');
  }

  await organisation.populate('owner', 'name email');
  await organisation.populate('address');

  success(res, 200, 'Organisation fetched successfully', { body: organisation });
});

/**
 * @description Resends a verification email to an employee.
 * @route POST /api/organisations/:organisationId/employees/:employeeId/resend-verification
 * @param {object} req - The request object containing organisation ID and employee ID in params.
 * @param {object} res - The response object.
 */
const resendEmployeeVerification = asyncErrorHandler(async (req, res) => {
  const { organisationId, employeeId } = req.params;
  const userId = req.user.user_id; // The user making the request (organisation owner)

  // 1. Verify if the requesting user is the owner of the organisation
  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }
  if (organisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Only the organisation owner can resend verification emails.');
  }

  // 2. Find the employee
  const employee = await User.findOne({ _id: employeeId, organisation: organisationId });
  if (!employee) {
    return error(res, 404, 'Employee not found in this organisation.');
  }

  // 3. Generate a new verification token
  const token = jwt.sign({ id: employee._id, email: employee.email }, process.env.JWT_SECRET, {
    expiresIn: '2h', // Token valid for 2 hours
  });

  // 4. Send a new verification email
  const frontendBaseUrl = process.env.FRONTEND_BASE_URL || 'https://workleisure.in';
  const verificationLink = `${frontendBaseUrl}/verify-email/${token}`;
  await sendEmail(
    employee.email,
    'Email Verification',
    'email_verification',
    { verificationLink, logo: process.env.LOGO_URL, roundLogo: process.env.ROUND_LOGO },
    { isTransactional: true },
  );

  // 5. Optionally, update employee's isVerified status to false if it was true
  // This ensures they have to re-verify if their status was somehow set to true without actual verification
  if (employee.isVerified) {
    employee.isVerified = false;
    await employee.save();
  }

  success(res, 200, 'Verification email resent successfully.', { email: employee.email });
});

/**
 * @description Updates an employee's block status within an organisation.
 * @route PUT /api/organisations/:organisationId/employees/:employeeId/block-status
 * @param {object} req - The request object containing organisation ID, employee ID in params and new isBlocked status in body.
 * @param {object} res - The response object.
 */
const updateEmployeeBlockStatus = asyncErrorHandler(async (req, res) => {
  const { organisationId, employeeId } = req.params;
  const { isBlocked } = req.body;
  const userId = req.user.user_id;

  const organisation = await Organisation.findById(organisationId);
  if (!organisation) {
    return error(res, 404, 'Organisation not found.');
  }

  if (organisation.owner.toString() !== userId.toString()) {
    return error(res, 403, 'Only the organisation owner can update employee block status.');
  }

  const employee = await User.findOneAndUpdate(
    { _id: employeeId, organisation: organisationId },
    { isBlocked },
    { new: true },
  ).select('-password');

  if (!employee) {
    return error(res, 404, 'Employee not found in this organisation.');
  }

  // Notify affected employee
  await createAndQueueNotification(
    employee._id,
    NOTIFICATION_TYPES.GENERAL,
    'employee_block_status_self',
    { companyName: organisation.companyName, isBlocked: isBlocked },
    `Your access to ${organisation.companyName} has been ${isBlocked ? 'blocked' : 'unblocked'}`,
    `Your access to the organisation "${organisation.companyName}" has been ${isBlocked ? 'blocked' : 'unblocked'}.`,
    { organisationId: organisationId, isBlocked: isBlocked, url: '/dashboard' },
  );

  // Notify organisation owner
  await createAndQueueNotification(
    organisation.owner,
    NOTIFICATION_TYPES.GENERAL,
    'employee_block_status_owner',
    { employeeName: employee.name, companyName: organisation.companyName, isBlocked: isBlocked },
    `Employee ${employee.name}'s access ${isBlocked ? 'blocked' : 'unblocked'}`,
    `Employee "${employee.name}"'s access to your organisation "${organisation.companyName}" has been ${isBlocked ? 'blocked' : 'unblocked'}.`,
    {
      organisationId: organisationId,
      employeeId: employeeId,
      isBlocked: isBlocked,
      url: '/dashboard',
    },
  );

  success(res, 200, 'Employee block status updated successfully', { body: employee });
});

module.exports = {
  createOrganisation,
  updateOrganisationProfile,
  getPendingOrganisations,
  verifyOrganisation,
  getAllOrganisations,
  getOrganisationById,
  deleteOrganisation,
  restoreOrganisation,
  adminCreateOrganisation,
  inviteEmployee,
  respondToInvitation,
  getOrganisationEmployees,
  updateOrganisationEmployee,
  removeOrganisationEmployee,
  addEmployeeToOrganisation,
  clockIn,
  clockOut,
  getOrganisationAttendance,
  getMyOrganisation,
  getOrganisationDashboardStats,
  resendEmployeeVerification,
  updateEmployeeBlockStatus,
};
