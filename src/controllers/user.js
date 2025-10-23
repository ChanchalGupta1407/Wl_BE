const User = require('../models/user');
const Entity = require('../models/entity');
const bcrypt = require('bcryptjs');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId, validateRequiredFields } = require('../utils/validationHelpers');

// get Logged In User
exports.getUserDetails = asyncErrorHandler(async (req, res) => {
  const { user_id, role, entity_id } = req.user;

  if (!isValidObjectId(user_id)) {
    return error(res, 400, 'Invalid User ID.');
  }

  let userQuery = await User.findById(user_id).select('-password');

  if (role === 'referral_partner') {
    userQuery = userQuery.populate('subscription');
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
    if (!isValidObjectId(entity_id)) {
      return error(res, 400, 'Invalid Entity ID.');
    }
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
  } else if (role === 'referral_partner' || 'professional') {
    response = {
      success: true,
      user: {
        user_id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        contact_no: user.contact_no,
        subscription: user.subscription,
      },
    };
  } else {
    return error(res, 403, 'Access denied for this role.');
  }
  success(res, 200, `Fetched logged in User Details `, { data: response });
});

exports.getUserDetailsById = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const user = await User.findById(userId).select('-password');

  if (!user) {
    return error(res, 404, 'User not found.');
  }

  success(res, 200, 'User details fetched successfully', { data: { user } });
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

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const { name, email, password, contact_no, profile_img, role, referral_code, isNewUser } =
    req.body;
  const updateData = {
    name,
    email,
    contact_no,
    profile_img,
    role,
    referral_code,
    isNewUser,
  };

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

  // ✅ Start with status filter for soft delete
  const query = { status: 'Active' }; // Only fetch non-archived users by default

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
    // Handle active/blocked filter
    if (status === 'active') {
      query.isBlocked = false;
    } else if (status === 'blocked') {
      query.isBlocked = true;
    }
  }

  const skip = (page - 1) * limit;

  const users = await User.find(query)
    .populate('entity_id', 'name address contact_no owner')
    .populate('referredBy', 'name email')
    .skip(skip)
    .limit(limit)
    .exec();

  const totalUsers = await User.countDocuments(query);

  const response = users.map((user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    contact_no: user.contact_no || '',
    role: user.role,
    isBlocked: user.isBlocked,
    entity_name: user.entity_id?.name || '',
    entity_address: user.entity_id?.address || '',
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

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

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
  const { role } = req.body;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const validationError = validateRequiredFields(req.body, ['role']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const user = await User.findByIdAndUpdate(userId, { role }, { new: true }).select('-password');

  if (!user) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, `User role changed to ${role} successfully`, {
    data: user,
  });
});
exports.deleteUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  // ✅ Instead of deleting, mark the user as Archived
  const user = await User.findByIdAndUpdate(
    userId,
    { status: 'Archived' }, // mark as archived
    { new: true }
  );

  if (!user) {
    return error(res, 404, 'User not found');
  }

  success(res, 200, 'User archived successfully', { body: user });
});


exports.getUserAttendance = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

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
