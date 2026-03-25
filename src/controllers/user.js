const User = require('../models/user');
const Entity = require('../models/entity');
const Address = require('../models/address'); // Import Address model
const bcrypt = require('bcryptjs');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');

// get Logged In User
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
          opening_time: entity.opening_time,
          closing_time: entity.closing_time,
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
        contact_no: user.contact_no,
        subscription: user.subscription,
        address: user.address,
        workLocation: user.workLocation,
        bio: user.bio,
        company: user.company,
        linkedin: user.linkedin,
        website: user.website,
        profile_img: user.profile_img,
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
    .lean();

  if (!user) {
    return error(res, 404, 'User not found.');
  }

  return success(res, 200, 'User details fetched successfully', {
    data: { user }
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
    .select('_id name email profile_img')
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
    website,
    communitySettings,
    address,
    workLocation,
  } = req.body;
  const updateData = {
    name,
    email,
    contact_no,
    profile_img,
    role,
    referral_code,
    isNewUser,
    bio,
    company,
    linkedin,
    website,
    communitySettings,
  };

  // Handle Address (single)
  if (address) {
  const { street, city, state, pincode, country } = address;
  const addressFields = { street, city, state, pincode, country };

  const isAddressEmpty = Object.values(addressFields).every((value) => !value);

  if (isAddressEmpty) {
    updateData.address = null;
  } else {
    const existingUser = await User.findById(userId);
    let userAddress = existingUser?.address
      ? await Address.findById(existingUser.address)
      : null;

    if (userAddress) {
      Object.assign(userAddress, addressFields);
      await userAddress.save();
    } else {
      userAddress = await Address.create(addressFields);
    }
    updateData.address = userAddress._id;
  }
  } else if (req.user.address) {
    updateData.address = null;
  }

  // Handle Work Location (similar logic as address)
if (workLocation) {
  const { street, city, state, pincode, country } = workLocation;
  const workLocationFields = { street, city, state, pincode, country };

    // Check if all work location fields are empty
  const isWorkLocationEmpty = Object.values(workLocationFields).every((value) => !value);

  if (isWorkLocationEmpty) {
      updateData.workLocation = null; // Set workLocation to null if all fields are empty
  } else {
    const existingUser = await User.findById(userId);
    let userWorkLocation = existingUser?.workLocation
      ? await Address.findById(existingUser.workLocation)
      : null;

    if (userWorkLocation) {
        // Update existing work location
      Object.assign(userWorkLocation, workLocationFields);
      await userWorkLocation.save();
    } else {
        // Create new work location
      userWorkLocation = await Address.create(workLocationFields);
    }
    updateData.workLocation = userWorkLocation._id;
  }
  } else if (req.user.workLocation) {
    // If workLocation is not provided in req.body but user has an existing workLocation, set it to null
    updateData.workLocation = null;
  }

  if (password) {
    const saltRounds = 10;
    updateData.password = await bcrypt.hash(password, saltRounds);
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
  const { page = 1, limit = 10, role, search, status } = req.query;

  // ✅ Fetch only non-deleted users
  const query = {
    isDeleted: { $ne: true },
  };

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
    User.find(query)
      .populate({
  path: 'entity_id',
  select: 'name address contact_no owner',
  populate: {
    path: 'address',
    select: 'formattedAddress street city state pincode country',
  },
})

      .populate('referredBy', 'name email')
      .sort({ createdAt: -1 })   // ⬅️ Added sorting (newest first)
      .skip(skip)
      .limit(limit)
      .exec(),

    User.countDocuments(query),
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
    user.entity_id?.address?.formattedAddress ||
    user.entity_id?.address?.street ||
    '',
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

  // const validationError = validateRequiredFields(req.body, ['role']);
  // if (validationError) {
  //   return error(res, 400, validationError);
  // }

  // Normalize the incoming role to match enum values
  role = role.toLowerCase().replace(/\s/g, '_');

  // Get allowed roles from the User model schema
  const allowedRoles = User.schema.path('role').enumValues;

  if (!allowedRoles.includes(role)) {
    return error(res, 400, `Invalid role provided. Allowed roles are: ${allowedRoles.join(', ')}`);
  }

  const user = await User.findByIdAndUpdate(userId, { role }, { new: true }).select('-password');

  if (!user) {
    return error(res, 404, 'User not found');
  }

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
