const User = require('../models/user');
const Entity = require('../models/entity');
const Address = require('../models/address'); // Import Address model
const bcrypt = require('bcryptjs');
const Booking = require('../models/booking');
const crypto = require('crypto');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  validateRequiredFields,
  isProfessionalProfileComplete,
} = require('../utils/validationHelpers');
const { validatePhoneNumber, formatPhoneNumber } = require('../helper/helperFunctions');

const LEAD_STATUS_OPTIONS = [
  'New',
  'Contacted',
  'Meeting/Demo',
  'Negotiation',
  'Converted',
  'Lost',
];

const isProfessionalLead = (user) => {
  if (user?.isDeleted === true) return false;
  if (user?.isLead === true) return true; // Prioritize explicit flag

  // Backward compatibility for existing records
  return (
    user?.role === 'professional' &&
    user?.isVerified === true &&
    (user?.isNewUser === true || !user?.contact_no || !user?.name || !user?.email)
  );
};

const createLeadActivity = ({ type = 'system', text, actor = 'admin', date = new Date() }) => ({
  type,
  text,
  actor,
  date,
});

const mapLeadActivities = (user) => {
  const activities = Array.isArray(user?.leadActivities)
    ? user.leadActivities
        .filter((activity) => activity?.text)
        .map((activity) => ({
          id: String(activity._id || activity.id || `${activity.type}-${activity.date}`),
          type: activity.type || 'system',
          text: activity.text,
          date: activity.date,
          actor: activity.actor || 'admin',
        }))
    : [];

  if (activities.length > 0) {
    return activities.sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0));
  }

  return [
    {
      id: `activity-${user._id}`,
      type: 'system',
      text: 'User verified with email OTP but has not completed the working professional profile yet.',
      date: user.updatedAt || user.createdAt,
      actor: 'system',
    },
  ];
};

const resolveLeadUserByLeadId = async (leadId, extraFields = '') => {
  if (!String(leadId).startsWith('otp-')) {
    return null;
  }

  const userId = String(leadId).replace(/^otp-/, '');
  const baseFields = [
    'name',
    'email',
    'role',
    'contact_no',
    'address',
    'isNewUser',
    'createdAt',
    'updatedAt',
    'lastLogin',
    'isDeleted',
    'isVerified',
    'leadStatus',
    'leadSource',
    'leadOwner',
    'leadCity',
    'leadTags',
    'leadNotes',
    'leadNextFollowUp',
    'leadLastActivity',
    'leadActivities',
  ];

  return User.findById(userId)
    .select(`${baseFields.join(' ')} ${extraFields}`.trim())
    .lean();
};

const mapProfessionalUserToLead = (user) => ({
  _id: `otp-${user._id}`,
  sourceId: user._id,
  leadSourceType: 'professional_signup',
  name: user.name || user.email?.split('@')[0] || 'N/A',
  email: user.email || 'N/A',
  phone: user.contact_no || 'N/A',
  type: 'Lead',
  source: user.leadSource || 'Email OTP',
  status: user.leadStatus || 'New',
  owner: user.leadOwner || 'N/A',
  city: user.leadCity || 'N/A',
  role: 'lead',
  tags: Array.isArray(user.leadTags) && user.leadTags.length > 0 ? user.leadTags : ['email-otp'],
  notes:
    user.leadNotes ||
    'Lead created through email OTP flow. Professional profile is still incomplete.',
  nextFollowUp: user.leadNextFollowUp || null,
  lastActivity: user.leadLastActivity || user.lastLogin || user.updatedAt || user.createdAt,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
  activities: mapLeadActivities(user),
});

exports.createAdminLead = asyncErrorHandler(async (req, res) => {
  const missingFields = validateRequiredFields(req.body, ['name', 'email']);
  if (missingFields) {
    return error(res, 400, missingFields);
  }

  const {
    name,
    email,
    phone,
    status = 'New',
    source = 'Admin Created',
    owner,
    city,
    tags,
    notes,
    nextFollowUp,
  } = req.body;

  const normalizedEmail = String(email).trim().toLowerCase();

  if (!normalizedEmail) {
    return error(res, 400, 'Email is required');
  }

  if (!LEAD_STATUS_OPTIONS.includes(status)) {
    return error(res, 400, 'Invalid lead status');
  }

  const existingUser = await User.findOne({
    email: normalizedEmail,
    isDeleted: { $ne: true },
  }).lean();

  if (existingUser) {
    return error(res, 409, 'A user with this email already exists');
  }

  const randomPassword = crypto.randomBytes(16).toString('hex');
  const hashedPassword = await bcrypt.hash(randomPassword, 10);
  const createdAt = new Date();
  const initialActivityText = notes
    ? 'Lead created by admin with initial notes.'
    : 'Lead created by admin.';

  const createdLead = await User.create({
    name: String(name).trim(),
    email: normalizedEmail,
    password: hashedPassword,
    role: 'professional',
    contact_no: phone ? String(phone).trim() : null,
    isVerified: true,
    isNewUser: true,
    isLead: true,
    leadStatus: status,
    leadSource: source || 'Admin Created',
    leadOwner: owner ? String(owner).trim() : null,
    leadCity: city ? String(city).trim() : null,
    leadTags: Array.isArray(tags)
      ? tags.filter(Boolean)
      : String(tags || '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
    leadNotes: notes ? String(notes).trim() : null,
    leadNextFollowUp: nextFollowUp ? new Date(nextFollowUp) : null,
    leadLastActivity: createdAt,
    leadActivities: [
      createLeadActivity({
        type: 'system',
        text: initialActivityText,
        actor: 'admin',
        date: createdAt,
      }),
    ],
  });

  return success(res, 201, 'Lead created successfully', {
    data: mapProfessionalUserToLead(createdLead),
  });
});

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
        linkedin: user.linkedin,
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
      updateData['notificationPreferences.receivePushNotifications'] = notificationPreferences.receivePushNotifications;
    }
    if (notificationPreferences.receiveEmailNotifications !== undefined) {
      updateData['notificationPreferences.receiveEmailNotifications'] = notificationPreferences.receiveEmailNotifications;
    }
    if (notificationPreferences.receiveSmsNotifications !== undefined) {
      updateData['notificationPreferences.receiveSmsNotifications'] = notificationPreferences.receiveSmsNotifications;
    }
    if (notificationPreferences.receiveWhatsappNotifications !== undefined) {
      updateData['notificationPreferences.receiveWhatsappNotifications'] = notificationPreferences.receiveWhatsappNotifications;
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

  const existingUserForCompletion = await User.findById(userId).select('role name email contact_no');
  if (existingUserForCompletion?.role === 'professional') {
    const nextName = updateData.name !== undefined ? updateData.name : existingUserForCompletion.name;
    const nextEmail = updateData.email !== undefined ? updateData.email : existingUserForCompletion.email;
    const nextContact = updateData.contact_no !== undefined ? updateData.contact_no : existingUserForCompletion.contact_no;

    if (nextName && nextEmail && nextContact) {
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

exports.getAdminLeads = asyncErrorHandler(async (req, res) => {
  const professionalUsers = await User.find({
    role: 'professional',
    isVerified: true,
    isDeleted: { $ne: true },
  })
    .select(
      'name email role contact_no address isNewUser createdAt updatedAt lastLogin isVerified leadStatus leadSource leadOwner leadCity leadTags leadNotes leadNextFollowUp leadLastActivity leadActivities',
    )
    .sort({ createdAt: -1 })
    .lean();

  const leads = professionalUsers
    .filter(isProfessionalLead)
    .map(mapProfessionalUserToLead)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return success(res, 200, 'Successfully fetched leads', {
    totalLeads: leads.length,
    data: leads,
  });
});

exports.getAdminLeadById = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;

  const user = await resolveLeadUserByLeadId(leadId);

  if (!user || !isProfessionalLead(user)) {
    return error(res, 404, 'Lead not found');
  }

  return success(res, 200, 'Lead fetched successfully', {
    data: mapProfessionalUserToLead(user),
  });
});

exports.updateAdminLead = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const leadUser = await resolveLeadUserByLeadId(leadId);

  if (!leadUser || !isProfessionalLead(leadUser)) {
    return error(res, 404, 'Lead not found');
  }

  const { name, email, phone, status, source, owner, city, tags, notes, nextFollowUp } = req.body;

  if (status && !LEAD_STATUS_OPTIONS.includes(status)) {
    return error(res, 400, 'Invalid lead status');
  }

  const activityDate = new Date();
  const activityEntries = [];
  const updateData = {
    leadLastActivity: activityDate,
  };

  if (typeof name !== 'undefined') updateData.name = name;
  if (typeof email !== 'undefined') updateData.email = String(email).trim().toLowerCase();
  if (typeof phone !== 'undefined') updateData.contact_no = phone || null;
  if (typeof status !== 'undefined') {
    updateData.leadStatus = status;
    if (status !== leadUser.leadStatus) {
      activityEntries.push(
        createLeadActivity({
          text: `Lead status changed from ${leadUser.leadStatus || 'N/A'} to ${status}.`,
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof source !== 'undefined') {
    const nextSource = source || 'Email OTP';
    updateData.leadSource = nextSource;
    if (nextSource !== (leadUser.leadSource || 'Email OTP')) {
      activityEntries.push(
        createLeadActivity({
          text: `Lead source updated to ${nextSource}.`,
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof owner !== 'undefined') {
    updateData.leadOwner = owner || null;
    if ((owner || null) !== (leadUser.leadOwner || null)) {
      activityEntries.push(
        createLeadActivity({
          text: owner ? `Lead owner assigned to ${owner}.` : 'Lead owner was cleared.',
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof city !== 'undefined') {
    updateData.leadCity = city || null;
    if ((city || null) !== (leadUser.leadCity || null)) {
      activityEntries.push(
        createLeadActivity({
          text: city ? `Lead city updated to ${city}.` : 'Lead city was cleared.',
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof notes !== 'undefined') {
    updateData.leadNotes = notes || null;
    if ((notes || null) !== (leadUser.leadNotes || null)) {
      activityEntries.push(
        createLeadActivity({
          text: 'Lead notes were updated.',
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof nextFollowUp !== 'undefined') {
    updateData.leadNextFollowUp = nextFollowUp ? new Date(nextFollowUp) : null;
    const currentFollowUp = leadUser.leadNextFollowUp
      ? new Date(leadUser.leadNextFollowUp).toISOString()
      : null;
    const nextFollowUpIso = nextFollowUp ? new Date(nextFollowUp).toISOString() : null;

    if (currentFollowUp !== nextFollowUpIso) {
      activityEntries.push(
        createLeadActivity({
          text: nextFollowUp
            ? `Next follow-up scheduled for ${new Date(nextFollowUp).toISOString().slice(0, 10)}.`
            : 'Next follow-up was cleared.',
          actor: 'admin',
          date: activityDate,
        }),
      );
    }
  }
  if (typeof tags !== 'undefined') {
    updateData.leadTags = Array.isArray(tags)
      ? tags.filter(Boolean)
      : String(tags || '')
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean);
  }

  const updateOperation = { $set: updateData };
  if (activityEntries.length > 0) {
    updateOperation.$push = {
      leadActivities: {
        $each: activityEntries,
        $position: 0,
      },
    };
  }

  const updatedUser = await User.findByIdAndUpdate(leadUser._id, updateOperation, { new: true })
    .select(
      'name email role contact_no address isNewUser createdAt updatedAt lastLogin isDeleted isVerified leadStatus leadSource leadOwner leadCity leadTags leadNotes leadNextFollowUp leadLastActivity leadActivities',
    )
    .lean();

  if (!updatedUser || !isProfessionalLead(updatedUser)) {
    return error(res, 404, 'Lead not found');
  }

  return success(res, 200, 'Lead updated successfully', {
    data: mapProfessionalUserToLead(updatedUser),
  });
});

exports.addAdminLeadActivity = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const { text, type = 'note' } = req.body;
  const leadUser = await resolveLeadUserByLeadId(leadId);

  if (!leadUser || !isProfessionalLead(leadUser)) {
    return error(res, 404, 'Lead not found');
  }

  const trimmedText = String(text || '').trim();
  if (!trimmedText) {
    return error(res, 400, 'Activity text is required');
  }

  if (!['note', 'system'].includes(type)) {
    return error(res, 400, 'Invalid activity type');
  }

  const activityDate = new Date();
  const updatedUser = await User.findByIdAndUpdate(
    leadUser._id,
    {
      $set: {
        leadLastActivity: activityDate,
      },
      $push: {
        leadActivities: {
          $each: [
            createLeadActivity({
              type,
              text: trimmedText,
              actor: 'admin',
              date: activityDate,
            }),
          ],
          $position: 0,
        },
      },
    },
    { new: true },
  )
    .select(
      'name email role contact_no address isNewUser createdAt updatedAt lastLogin isDeleted isVerified leadStatus leadSource leadOwner leadCity leadTags leadNotes leadNextFollowUp leadLastActivity leadActivities',
    )
    .lean();

  if (!updatedUser || !isProfessionalLead(updatedUser)) {
    return error(res, 404, 'Lead not found');
  }

  return success(res, 200, 'Lead activity added successfully', {
    data: mapProfessionalUserToLead(updatedUser),
  });
});

exports.deleteAdminLead = asyncErrorHandler(async (req, res) => {
  const { leadId } = req.params;
  const leadUser = await resolveLeadUserByLeadId(leadId);

  if (!leadUser || !isProfessionalLead(leadUser)) {
    return error(res, 404, 'Lead not found');
  }

  await User.findByIdAndUpdate(leadUser._id, {
    $set: {
      isDeleted: true,
      leadLastActivity: new Date(),
    },
  });

  return success(res, 200, 'Lead deleted successfully');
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
