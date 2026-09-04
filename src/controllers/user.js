const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const Address = require('../models/address'); // Import Address model
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  validateRequiredFields,
  isProfessionalProfileComplete,
} = require('../utils/validationHelpers');
const { validatePhoneNumber, formatPhoneNumber } = require('../helper/helperFunctions');

exports.getUserDetails = asyncErrorHandler(async (req, res) => {
  const { user_id, role, entity_id } = req.user;

  let userQuery = User.findById(user_id)
    .select('-password')
    .populate('address')
    .populate('workLocation');

  if (role === 'referral_partner') {
    userQuery = userQuery.populate('activeSubscription');
  }

  const user = await userQuery;

  if (!user) {
    return error(res, 404, 'User not found.');
  }
  let response = {};
  if (role === 'admin') {
    response = {
      success: true,
      user: {
        user_id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profile_img: user.profile_img,
        photoURL: user.photoURL,
      },
    };
  } else if (role === 'entity_manager') {
    // Entity ID is validated by auth middleware, just check if it exists
    const entity = await Entity.findById(entity_id);
    if (!entity) {
      return error(res, 404, 'Entity not found.');
    }
    response = {
      success: true,
      user: {
        user_id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isNewUser: user.isNewUser,
        entity: {
          entity_id: entity._id,
          entity_name: entity.name,
          address: entity.address,
          status: entity.status,
        },
      },
    };
  } else if (role === 'referral_partner' || role === 'professional') {
    response = {
      success: true,
      user: {
        user_id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isNewUser: user.isNewUser,
        profileComplete: role === 'professional' ? isProfessionalProfileComplete(user) : undefined,
        hasPasswordSet: user.passwordSetByUser !== false,
        contact_no: user.contact_no,
        subscription: user.subscription,
        address: user.address,
        workLocation: user.workLocation,
        bio: user.bio,
        company: user.company,
        designation: user.designation,
        linkedin: user.linkedin,
        instagram: user.instagram,
        website: user.website,
        profile_img: user.profile_img,
        photoURL: user.photoURL,
        communitySettings: user.communitySettings,
      },
    };
  } else {
    return error(res, 403, 'Access denied for this role.');
  }
  success(res, 200, `Fetched logged in User Details `, { data: response });
});

exports.getUserDetailsById = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;

  const user = await User.findById(userId)
    .select('-password')
    .populate('address')
    .populate('workLocation')
    .populate({
      path: 'entity_id',
      select: 'name address',
      populate: {
        path: 'address',
        select: 'formattedAddress street city state pincode country',
      },
    })
    .populate('organisation', 'name')
    .lean();

  if (!user) {
    return error(res, 404, 'User not found.');
  }

  return success(res, 200, 'User details fetched successfully', {
    data: { user },
  });
});

exports.searchUsers = asyncErrorHandler(async (req, res) => {
  const { q } = req.query;

  if (!q || q.length < 2) {
    return success(res, 200, 'Please provide a search query of at least 2 characters.', {
      body: [],
    });
  }

  const users = await User.find({
    $or: [{ name: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }],
  })
    .select('_id name email profile_img photoURL')
    .limit(10);

  success(res, 200, 'Users fetched successfully', { body: users });
});

exports.updateUserDetails = asyncErrorHandler(async (req, res) => {
  const userId = req.body.userId || req.user.user_id;
  if (!userId) {
    return error(res, 400, 'User ID is missing');
  }

  const {
    name,
    email,
    password,
    contact_no,
    profile_img,
    role,
    referral_code,
    isNewUser,
    bio,
    company,
    linkedin,
    instagram,
    website,
    communitySettings,
    notificationPreferences,
    address,
    workLocation,
    photoURL,
    designation,
    employeeId,
    dob,
    isVerified,
  } = req.body;

  const updateData = {};

  // Safely assign top-level fields if they are explicitly provided
  if (name !== undefined) updateData.name = name;
  if (email !== undefined) updateData.email = email;
  if (profile_img !== undefined) updateData.profile_img = profile_img;
  if (photoURL !== undefined) updateData.photoURL = photoURL;
  if (role !== undefined) updateData.role = role;
  if (referral_code !== undefined) updateData.referral_code = referral_code;
  if (isNewUser !== undefined) updateData.isNewUser = isNewUser;
  if (bio !== undefined) updateData.bio = bio;
  if (company !== undefined) updateData.company = company;
  if (linkedin !== undefined) updateData.linkedin = linkedin;
  if (instagram !== undefined) updateData.instagram = instagram;
  if (website !== undefined) updateData.website = website;
  if (designation !== undefined) updateData.designation = designation;
  if (employeeId !== undefined) updateData.employeeId = employeeId;
  if (dob !== undefined) updateData.dob = dob;
  if (isVerified !== undefined) updateData.isVerified = isVerified;

  // Handle communitySettings with dot notation
  if (communitySettings) {
    if (communitySettings.defaultVisibility !== undefined) {
      updateData['communitySettings.defaultVisibility'] = communitySettings.defaultVisibility;
    }
    if (communitySettings.hideMyRegularStatus !== undefined) {
      updateData['communitySettings.hideMyRegularStatus'] = communitySettings.hideMyRegularStatus;
    }
  }

  // Handle notificationPreferences with dot notation
  if (notificationPreferences) {
    if (notificationPreferences.receivePushNotifications !== undefined) {
      updateData['notificationPreferences.receivePushNotifications'] =
        notificationPreferences.receivePushNotifications;
    }
    if (notificationPreferences.receiveEmailNotifications !== undefined) {
      updateData['notificationPreferences.receiveEmailNotifications'] =
        notificationPreferences.receiveEmailNotifications;
    }
    if (notificationPreferences.receiveSmsNotifications !== undefined) {
      updateData['notificationPreferences.receiveSmsNotifications'] =
        notificationPreferences.receiveSmsNotifications;
    }
    if (notificationPreferences.receiveWhatsappNotifications !== undefined) {
      updateData['notificationPreferences.receiveWhatsappNotifications'] =
        notificationPreferences.receiveWhatsappNotifications;
    }
  }

  // Handle Address (single)
  if (address !== undefined) {
    const { street, city, state, pincode, country } = address || {};
    const addressFields = { street, city, state, pincode, country };

    const isAddressEmpty = Object.values(addressFields).every((value) => !value);

    if (isAddressEmpty) {
      updateData.address = null;
    } else {
      const existingUser = await User.findById(userId);
      let userAddress = existingUser?.address ? await Address.findById(existingUser.address) : null;

      if (userAddress) {
        Object.assign(userAddress, addressFields);
        await userAddress.save();
      } else {
        userAddress = await Address.create(addressFields);
      }
      updateData.address = userAddress._id;
    }
  }

  // Handle Work Location (similar logic as address)
  if (workLocation !== undefined) {
    const { street, city, state, pincode, country } = workLocation || {};
    const workLocationFields = { street, city, state, pincode, country };

    const isWorkLocationEmpty = Object.values(workLocationFields).every((value) => !value);

    if (isWorkLocationEmpty) {
      updateData.workLocation = null;
    } else {
      const existingUser = await User.findById(userId);
      let userWorkLocation = existingUser?.workLocation
        ? await Address.findById(existingUser.workLocation)
        : null;

      if (userWorkLocation) {
        Object.assign(userWorkLocation, workLocationFields);
        await userWorkLocation.save();
      } else {
        userWorkLocation = await Address.create(workLocationFields);
      }
      updateData.workLocation = userWorkLocation._id;
    }
  }

  // Handle Bank Details
  if (req.body.bankDetails) {
    if (req.body.bankDetails.accountNumber !== undefined) {
      updateData['bankDetails.accountNumber'] = req.body.bankDetails.accountNumber;
    }
    if (req.body.bankDetails.ifsc !== undefined) {
      updateData['bankDetails.ifsc'] = req.body.bankDetails.ifsc;
    }
    if (req.body.bankDetails.beneficiaryName !== undefined) {
      updateData['bankDetails.beneficiaryName'] = req.body.bankDetails.beneficiaryName;
    }
  }

  if (req.body.cashoutFrequency !== undefined) {
    updateData.cashoutFrequency = req.body.cashoutFrequency;
  }

  if (password) {
    const saltRounds = 10;
    updateData.password = await bcrypt.hash(password, saltRounds);
    updateData.passwordSetByUser = true;
  }

  if (contact_no !== undefined) {
    updateData.contact_no = contact_no ? String(contact_no).trim() : null;

    if (updateData.contact_no) {
      if (!validatePhoneNumber(updateData.contact_no)) {
        return error(
          res,
          400,
          'Invalid contact number format. Please enter a valid 10-digit number or with country code.',
        );
      }
      updateData.contact_no = formatPhoneNumber(updateData.contact_no);

      const existingPhoneUser = await User.findOne({
        contact_no: updateData.contact_no,
        _id: { $ne: userId },
      }).select('_id');

      if (existingPhoneUser) {
        return error(res, 400, 'Contact number is already registered');
      }
    }
  }

  const existingUserForCompletion = await User.findById(userId).select(
    'role name email contact_no linkedin instagram',
  );
  if (existingUserForCompletion?.role === 'professional') {
    const nextName =
      updateData.name !== undefined ? updateData.name : existingUserForCompletion.name;
    const nextEmail =
      updateData.email !== undefined ? updateData.email : existingUserForCompletion.email;
    const nextContact =
      updateData.contact_no !== undefined
        ? updateData.contact_no
        : existingUserForCompletion.contact_no;
    const nextLinkedin =
      updateData.linkedin !== undefined ? updateData.linkedin : existingUserForCompletion.linkedin;
    const nextInstagram =
      updateData.instagram !== undefined
        ? updateData.instagram
        : existingUserForCompletion.instagram;

    if (nextName && nextEmail && nextContact && (nextLinkedin || nextInstagram)) {
      updateData.isNewUser = false;
      updateData.isLead = false;
      updateData.leadStatus = 'Converted';
    }
  }

  const updatedUser = await User.findByIdAndUpdate(userId, { $set: updateData }, { new: true })
    .select('-password')
    .lean();

  if (!updatedUser) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, 'Userdetails updated successfully', { data: updatedUser });
});

exports.getAllUsers = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, role, search, status, includeDeleted, onlyDeleted } = req.query;

  // ✅ Fetch non-deleted users by default, unless includeDeleted or onlyDeleted is true
  const query = {};
  if (onlyDeleted === 'true') {
    query.isDeleted = true;
  } else if (includeDeleted !== 'true') {
    query.isDeleted = { $ne: true };
  }

  const options =
    includeDeleted === 'true' || onlyDeleted === 'true' ? { _includeDeleted: true } : {};

  if (role) {
    query.role = role;
  }

  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  if (status) {
    if (status === 'active') {
      query.isBlocked = false;
    } else if (status === 'blocked') {
      query.isBlocked = true;
    }
  }

  const skip = (page - 1) * limit;

  const [users, totalUsers] = await Promise.all([
    User.find(query, null, options)
      .populate({
        path: 'entity_id',
        select: 'name address contact_no owner',
        populate: {
          path: 'address',
          select: 'formattedAddress street city state pincode country',
        },
      })

      .populate('referredBy', 'name email')
      .sort({ createdAt: -1 }) // ⬅️ Added sorting (newest first)
      .skip(skip)
      .limit(limit)
      .exec(),

    User.countDocuments(query).setOptions(options),
  ]);

  const response = users.map((user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    contact_no: user.contact_no || '',
    role: user.role,
    isBlocked: user.isBlocked,
    entity_name: user.entity_id?.name || '',
    entity_address:
      user.entity_id?.address?.formattedAddress || user.entity_id?.address?.street || '',
    referredBy: user.referredBy
      ? {
          id: user.referredBy._id,
          name: user.referredBy.name,
          email: user.referredBy.email,
        }
      : null,
    createdAt: user.createdAt,
  }));

  success(res, 200, 'Successfully fetched users', {
    currentPage: page,
    totalPages: Math.ceil(totalUsers / limit),
    totalUsers,
    data: response,
  });
});

exports.exportUsers = asyncErrorHandler(async (req, res) => {
  const { role, search, status, includeDeleted, onlyDeleted } = req.query;

  const query = {};
  if (onlyDeleted === 'true') {
    query.isDeleted = true;
  } else if (includeDeleted !== 'true') {
    query.isDeleted = { $ne: true };
  }

  const options =
    includeDeleted === 'true' || onlyDeleted === 'true' ? { _includeDeleted: true } : {};

  if (role) {
    query.role = role;
  }

  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  if (status) {
    if (status === 'active') {
      query.isBlocked = false;
    } else if (status === 'blocked') {
      query.isBlocked = true;
    }
  }

  const users = await User.find(query, null, options)
    .populate({
      path: 'entity_id',
      select: 'name address contact_no owner',
      populate: {
        path: 'address',
        select: 'formattedAddress street city state pincode country',
      },
    })
    .populate('referredBy', 'name email')
    .sort({ createdAt: -1 })
    .exec();

  const data = users.map((user) => ({
    ID: user._id.toString(),
    Name: user.name || 'N/A',
    Email: user.email || 'N/A',
    'Contact No': user.contact_no || 'N/A',
    Role: user.role || 'N/A',
    Status: user.isBlocked ? 'Blocked' : 'Active',
    'Entity Name': user.entity_id?.name || 'N/A',
    'Entity Address': user.entity_id?.address?.formattedAddress || user.entity_id?.address?.street || 'N/A',
    'Referred By Name': user.referredBy?.name || 'N/A',
    'Referred By Email': user.referredBy?.email || 'N/A',
    'Created At': user.createdAt ? user.createdAt.toISOString() : 'N/A',
  }));

  const { Parser } = require('json2csv');
  const fields = Object.keys(data[0] || {});
  const parser = new Parser({ fields });
  const csv = data.length > 0 ? parser.parse(data) : parser.parse({});

  res.header('Content-Type', 'text/csv');
  res.attachment('users_export.csv');
  return res.send(csv);
});

exports.blockUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { isBlocked } = req.body;

  const user = await User.findByIdAndUpdate(userId, { isBlocked }, { new: true }).select(
    '-password',
  );

  if (!user) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, `User ${isBlocked ? 'blocked' : 'unblocked'} successfully`, { data: user });
});
exports.changeUserRole = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  let { role } = req.body; // Use 'let' to allow modification

  // Normalize the incoming role to match enum values
  role = role.toLowerCase().replace(/\s/g, '_');

  // Get allowed roles from the User model schema
  const allowedRoles = User.schema.path('role').enumValues;

  if (!allowedRoles.includes(role)) {
    return error(res, 400, `Invalid role provided. Allowed roles are: ${allowedRoles.join(', ')}`);
  }

  const user = await User.findById(userId).select('-password');

  if (!user) {
    return error(res, 404, 'User not found');
  }

  const oldRole = user.role;
  if (oldRole === role) {
    return success(res, 200, 'User is already in this role', { data: user });
  }

  // Handle side-effects based on new role
  if (role === 'entity_manager') {
    let entity = await Entity.findOne({ owner: user._id });
    if (!entity) {
      entity = new Entity({
        name: user.company || user.name,
        email: user.email,
        contact_no: user.contact_no,
        owner: user._id,
        status: 'Closed',
        activity_status: 'Deactive',
        audit_status: 'Pending',
        walletBalance: 0,
        location: {
          type: 'Point',
          coordinates: [75.7873, 26.9124], // Default to Jaipur coordinates
        },
      });
      await entity.save();
    }
    user.entity_id = entity._id;
    // Force onboarding if the entity hasn't been completely set up
    if (entity.audit_status === 'Pending' || entity.onboardingPayment?.status === 'pending') {
      user.isNewUser = true;
    }
  } else if (role === 'organisation' || role === 'org_admin') {
    let org = await Organisation.findOne({ owner: user._id });
    if (!org) {
      org = new Organisation({
        companyName: user.company || user.name,
        email: user.email,
        contact_no: user.contact_no || '0000000000', // required field fallback
        owner: user._id,
      });
      await org.save();
    }
    user.organisation = org._id;
  }

  user.role = role;
  await user.save();

  success(res, 200, `User role changed to ${user.role} successfully`, {
    data: user,
  });
});

exports.deleteUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const updates = req.body;

  const user = await User.findByIdAndUpdate(userId, { isDeleted: true });

  if (!user) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, 'User soft deleted successfully', { body: user });
});

/**
 * @description Restores a soft-deleted user. This is an administrative action.
 * @route PATCH /api/admin/users/:userId/restore
 * @param {object} req - The request object containing the user ID in params.
 * @param {object} res - The response object.
 */
exports.restoreUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;

  const user = await User.findOne({ _id: userId, isDeleted: true }, null, {
    _includeDeleted: true,
  });
  if (!user) {
    return error(res, 404, 'Deleted user not found');
  }

  user.isDeleted = false;
  await user.save();

  success(res, 200, 'User restored successfully', { data: user });
});

/**
 * @description Registers or updates a device FCM token for push notifications
 */
exports.registerDevice = asyncErrorHandler(async (req, res) => {
  const { fcmToken, platform } = req.body;
  const userId = req.user.user_id;

  if (!fcmToken) {
    return error(res, 400, 'FCM Token is required');
  }

  // 1. Remove this token from any other user (security: one token, one user)
  await User.updateMany(
    { _id: { $ne: userId }, 'devices.fcmToken': fcmToken },
    { $pull: { devices: { fcmToken } } },
  );

  // 2. Add or update the token for the current user
  const user = await User.findById(userId);
  if (!user) return error(res, 404, 'User not found');

  const existingDeviceIndex = user.devices.findIndex((d) => d.fcmToken === fcmToken);

  if (existingDeviceIndex > -1) {
    // Update existing device
    user.devices[existingDeviceIndex].platform =
      platform || user.devices[existingDeviceIndex].platform;
    user.devices[existingDeviceIndex].lastUsed = new Date();
  } else {
    // Add new device
    user.devices.push({
      fcmToken,
      platform: platform || 'web',
      lastUsed: new Date(),
    });
  }

  // Limit to a reasonable number of devices (e.g., 5) to prevent array bloat
  if (user.devices.length > 5) {
    user.devices.sort((a, b) => b.lastUsed - a.lastUsed);
    user.devices = user.devices.slice(0, 5);
  }

  await user.save();

  success(res, 200, 'Device registered successfully');
});

exports.getUserAttendance = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const filter = { user_id: userId };

  const attendance = await Booking.find(filter)
    .populate('entity_id', 'name')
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
 * @description Generates a magic login token for an admin to login as another user
 * @route POST /api/admin/users/:userId/magic-link
 */
exports.generateMagicLinkToken = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;

  // The request should come from an admin, which is handled by the authorize(['admin']) middleware in the route.
  const targetUser = await User.findById(userId);

  if (!targetUser) {
    return error(res, 404, 'Target user not found');
  }

  // Generate a short-lived token (10 minutes) containing the target user's ID
  const token = jwt.sign(
    {
      userId: targetUser._id,
      purpose: 'magic_login',
    },
    process.env.JWT_SECRET,
    { expiresIn: '10m' },
  );

  success(res, 200, 'Magic link token generated successfully', { token });
});

exports.updateTourStatus = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { status } = req.body;

  if (!['completed', 'skipped'].includes(status)) {
    return error(res, 400, 'Invalid status. Must be "completed" or "skipped".');
  }

  const updateData = {};
  if (status === 'completed') {
    updateData.tourCompleted = true;
  } else if (status === 'skipped') {
    updateData.tourLastSkippedAt = new Date();
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    { $set: updateData },
    { new: true },
  ).select('-password');

  if (!updatedUser) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, 'Tour status updated successfully', { data: updatedUser });
});
