// controllers/restaurantController.js
const Menu = require('../models/Menu');
const MasterData = require('../models/masterData');
const User = require('../models/user');
const Entity = require('../models/entity');
const KeyHighlight = require('../models/keyhiglights');
const Table = require('../models/tables');
const mongoose = require('mongoose');
const { uploadFileToS3 } = require('../utils/s3Uploader');
const multer = require('multer');
const {
  getEntityTimeStatus,
  calculateDistance,
  buildBaseQuery,
} = require('../utils/currentStatus');
const { invokeBedrockImageAnalysis } = require('../services/bedrockService');
require('dotenv').config();
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  checkRole,
  isValidObjectId,
  validateRequiredFields,
  geocodeAddress,
} = require('../utils/validationHelpers');

// Default fallback location
const DEFAULT_LOCATION = {
  lat: 26.9124,
  lng: 75.7873,
};
//multer Config
const storage = multer.memoryStorage();
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png'];

  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file format. Only jpeg, jpg, and png are allowed'), false);
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: fileFilter,
});

// Get all entities
exports.getAllEntitiesForAdmin = asyncErrorHandler(async function (req, res) {
  if (!checkRole(req.user.role, ['admin'])) {
    return error(res, 403, 'Access denied. Admin privileges required.');
  }
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const { fromDate, toDate, entity_name, status, activity_status, audit_status } = req.query;
  const query = {};
  if (fromDate && toDate) {
    query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
  } else if (fromDate) {
    query.createdAt = { $gte: new Date(fromDate) };
  } else if (toDate) {
    query.createdAt = { $lte: new Date(toDate) };
  }

  if (entity_name) query.name = { $regex: entity_name, $options: 'i' };
  if (status) query.status = status;
  if (activity_status) query.activity_status = activity_status;
  if (audit_status) query.audit_status = audit_status;

  const [entities, total] = await Promise.all([
    Entity.find(query)
      .populate('amenities.amenity')
      .populate('spacetypes.spacetype')
      .populate('owner', 'name email')
      .populate('referredBy', 'name email')
      .populate({
        path: 'tables',
        select: 'table_no occupancy available_seats isAvailable',
      })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Entity.countDocuments(query),
  ]);

  const totalPages = Math.ceil(total / parseInt(limit));

  success(res, 200, 'All entities fetched successfully', {
    data: entities,
    pagination: {
      total,
      totalPages,
      currentPage: page,
      itemsPerPage: parseInt(limit),
    },
  });
});
const formatHighlight = (highlight, isCustom = true) => ({
  _id: highlight._id,
  id: highlight._id,
  name: highlight.name || highlight.label,
  label: highlight.label || highlight.name,
  icon: highlight.icon || 'Star',
  color: highlight.color || '#000000',
  isCustom,
});

// Admin Entity Management
exports.addEntity = asyncErrorHandler(async function (req, res) {
  const { role, user_id } = req.user;
  const {
    name,
    email,
    address,
    contact_no,
    opening_time,
    closing_time,
    status,
    amenities,
    spacetypes,
    tables,
    bookings,
    customers,
    images,
    referredBy,
    keyHighlight,
    mockReview,
    currentStatus,
    weeklyAvailability,
    location,
  } = req.body;

  if (role === 'referral_partner') {
    const existingEntity = await Entity.findOne({ email });
    if (existingEntity) {
      return error(res, 400, 'An entity with this email already exists');
    }
  }

  const validationError = validateRequiredFields(req.body, ['name', 'email', 'address']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  //if any table has <= 2 seats
  let allowIndividualBooking = false;
  if (tables && tables.length > 0) {
    const populatedTables = await Table.find({ _id: { $in: tables } });
    allowIndividualBooking = populatedTables.some((t) => t.seats <= 2);
  }

  const newEntity = new Entity({
    name,
    email,
    address,
    contact_no,
    date: new Date(),
    opening_time,
    closing_time,
    status,
    amenities,
    spacetypes,
    tables,
    bookings,
    customers,
    images,
    referredBy,
    weeklyAvailability: weeklyAvailability || [],
    keyHighlight: keyHighlight || [],
    mockReview: mockReview || { rating: 0, totalReviews: 0, reviews: [] },
    currentStatus: currentStatus || 'Closed',
    allowIndividualBooking,
  });

  if (role === 'referral_partner') {
    newEntity.referredBy = user_id;
  } else if (role === 'entity_manager') {
    newEntity.owner = user_id;
  } else {
    return error(res, 403, 'Unauthorized access. Role not supported.');
  }

  // location handling
  if (location && location.lat !== undefined && location.lng !== undefined) {
    newEntity.location = {
      type: 'Point',
      coordinates: [location.lng, location.lat],
    };
  } else {
    try {
      const geo = await geocodeAddress(address);
      if (geo && geo.lat !== undefined && geo.lng !== undefined) {
        newEntity.location = {
          type: 'Point',
          coordinates: [geo.lng, geo.lat],
        };
      } else {
        newEntity.location = {
          type: 'Point',
          coordinates: [75.7873, 26.9124],
        };
      }
    } catch (err) {
      newEntity.location = {
        type: 'Point',
        coordinates: [75.7873, 26.9124],
      };
    }
  }

  await newEntity.save();

  success(res, 201, 'Entity added successfully', { data: newEntity });
});

exports.getEntity = asyncErrorHandler(async function (req, res) {
  try {
    const page = parseInt(req.body.page) || 1;
    const limit = parseInt(req.body.limit) || 10;
    const skip = (page - 1) * limit;

    const { lat = DEFAULT_LOCATION.lat, lng = DEFAULT_LOCATION.lng, maxDistance = 5 } = req.query;
    let searchQuery = {};

    if (lat && lng && !isNaN(parseFloat(lat)) && !isNaN(parseFloat(lng))) {
      searchQuery = buildBaseQuery(parseFloat(lng), parseFloat(lat), parseFloat(maxDistance), true);
    }

    const {
      fromDate,
      toDate,
      entity_name,
      status,
      activity_status,
      audit_status,
      opening_time,
      closing_time,
      search,
      amenities: amenitiesParam,
      spacetypes: spacetypesParam,
    } = req.body;

    const countQuery = buildBaseQuery(
      parseFloat(lng),
      parseFloat(lat),
      parseFloat(maxDistance),
      false,
    );

    const amenities = Array.isArray(amenitiesParam)
      ? amenitiesParam
      : amenitiesParam && typeof amenitiesParam === 'string'
        ? amenitiesParam.split(',').filter(Boolean)
        : [];

    const spacetypes = Array.isArray(spacetypesParam)
      ? spacetypesParam
      : spacetypesParam && typeof spacetypesParam === 'string'
        ? spacetypesParam.split(',').filter(Boolean)
        : [];

    const query = { status: { $ne: 'deleted' } };

    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) query.createdAt.$gte = new Date(fromDate);
      if (toDate) query.createdAt.$lte = new Date(toDate);
    }

    if (opening_time) query.opening_time = { $lte: opening_time };
    if (closing_time) query.closing_time = { $gte: closing_time };

    const orConditions = [];

    if (search) {
      orConditions.push(
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { 'address.formattedAddress': { $regex: search, $options: 'i' } },
      );
    }

    if (entity_name) {
      orConditions.push({ name: { $regex: entity_name, $options: 'i' } });
    }

    if (status) orConditions.push({ status: status });
    if (activity_status) orConditions.push({ activity_status: activity_status });
    if (audit_status) orConditions.push({ audit_status: audit_status });

    if (amenities.length > 0) {
      const amenityIds = amenities.map((id) => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'amenities.amenity': { $in: amenityIds } });
    }

    if (spacetypes.length > 0) {
      const spacetypeIds = spacetypes.map((id) => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'spacetypes.spacetype': { $in: spacetypeIds } });
    }

    if (orConditions.length > 0) {
      query.$or = orConditions;
    }

    const [entities, total] = await Promise.all([
      Entity.find(query)
        .populate({
          path: 'amenities.amenity',
          select: '_id type value description icon isActive',
        })
        .populate({
          path: 'spacetypes.spacetype',
          select: '_id type value description icon isActive',
        })
        .populate({
          path: 'tables',
          select: '_id table_no occupancy available_seats isAvailable entity',
          match: { isAvailable: true },
        })
        .populate({
          path: 'address',
          select: 'formattedAddress street city state country postalCode',
        })
        .populate({
          path: 'location',
          select: 'type coordinates',
        })
        .select(
          'name email contact_no address location images status activity_status audit_status opening_time closing_time weeklyAvailability keyHighlights mockReview verification',
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Entity.countDocuments(query),
    ]);

    const formattedEntities = entities.map((entity) => {
      const currentStatus = getEntityTimeStatus(entity.opening_time, entity.closing_time);

      // ✅ Distance Calculation Added
      let distance = null;
      if (
        entity.location &&
        entity.location.coordinates &&
        entity.location.coordinates.length === 2 &&
        lat &&
        lng
      ) {
        const [entityLng, entityLat] = entity.location.coordinates;
        distance = calculateDistance(
          parseFloat(entityLng),
          parseFloat(entityLat),
          parseFloat(lat),
          parseFloat(lng),
          true, // return in meters
        );
      }

      const tables = (entity.tables || []).map((table) => ({
        _id: table._id,
        table_no: table.table_no,
        occupancy: table.occupancy,
        isAvailable: table.isAvailable,
        entity: table.entity,
      }));

      const formattedAmenities = (entity.amenities || []).map((a) => ({
        amenity: a.amenity
          ? {
              _id: a.amenity._id,
              type: a.amenity.type,
              value: a.amenity.value,
              description: a.amenity.description,
              icon: a.amenity.icon,
              isActive: a.amenity.isActive,
            }
          : null,
        status: a.status || 'Pending',
        isVerified: a.isVerified || false,
        imageUrl: a.imageUrl || null,
        verificationResult: a.verificationResult || null,
        _id: a._id,
      }));

      const formattedSpacetypes = (entity.spacetypes || []).map((s) => ({
        spacetype: s.spacetype
          ? {
              _id: s.spacetype._id,
              type: s.spacetype.type,
              value: s.spacetype.value,
              description: s.spacetype.description,
              icon: s.spacetype.icon,
              isActive: s.spacetype.isActive,
            }
          : null,
        status: s.status || 'Pending',
        imageUrl: s.imageUrl || null,
        isVerified: s.isVerified || false,
        verificationResult: s.verificationResult || null,
        _id: s._id,
      }));

      const response = {
        location: entity.location,
        _id: entity._id,
        name: entity.name,
        address: entity.address
          ? {
              _id: entity.address._id,
              street: entity.address.street || '',
              city: entity.address.city || '',
              state: entity.address.state || '',
              country: entity.address.country || '',
            }
          : {
              _id: null,
              street: '',
              city: '',
              state: '',
              country: '',
            },
        email: entity.email,
        contact_no: entity.contact_no,
        status: entity.status || 'Closed',
        tables: tables,
        images: entity.images || [],
        amenities: formattedAmenities,
        spacetypes: formattedSpacetypes,
        weeklyAvailability: entity.weeklyAvailability || {
          Monday: { open: '09:00', close: '18:00', status: 'Open' },
          Tuesday: { open: '09:00', close: '18:00', status: 'Open' },
          Wednesday: { open: '09:00', close: '18:00', status: 'Open' },
          Thursday: { open: '09:00', close: '18:00', status: 'Open' },
          Friday: { open: '09:00', close: '18:00', status: 'Open' },
          Saturday: { open: '09:00', close: '18:00', status: 'Closed' },
          Sunday: { open: '09:00', close: '18:00', status: 'Closed' },
        },
        keyHighlights: entity.keyHighlights || [],
        mockReview: entity.mockReview || {
          rating: 0,
          totalReviews: 0,
          reviews: [],
        },
        verification: entity.verification || {
          isVerified: false,
          verificationResult: null,
          uploadedAt: null,
        },
        activity_status: entity.activity_status || 'Inactive',
        audit_status: entity.audit_status || 'Pending',
        currentStatus: currentStatus,
        // ✅ Include computed distance in meters
        distance: distance,
      };

      return response;
    });

    const totalPages = Math.ceil(total / limit);

    return success(res, 200, 'Entities fetched successfully', {
      data: formattedEntities,
      pagination: {
        total,
        totalPages,
        currentPage: page,
        itemsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (err) {
    console.error('Error in getEntity:', err);
    return error(res, 500, 'Failed to fetch entities. Please try again later.');
  }
});

exports.getEntityById = asyncErrorHandler(async function (req, res) {
  let entityId;

  if (req.user.role === 'entity_manager') {
    entityId = req.user.entity_id;
    if (req.params.id && req.params.id !== req.user.entity_id.toString()) {
      return error(res, 403, 'Access denied. Entity Manager can only access their own entity.');
    }
  } else {
    entityId = req.params.id || req.user.entity_id;
  }

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const entity = await Entity.findById(entityId)
    .populate('amenities.amenity', '_id title description logo')
    .populate('spacetypes.spacetype', '_id title description logo')
    .populate('bookings')
    .populate('owner');

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  const adminHighlights = await KeyHighlight.find({
    entityId,
    referenceId: { $ne: null },
  }).populate('referenceId', '_id name icon');

  const keyHighlights = [
    ...(entity.keyHighlights || []).filter((h) => h.isCustom).map((h) => formatHighlight(h, true)),

    ...adminHighlights
      .filter((sel) => sel.referenceId)
      .map((sel) => ({
        _id: sel.referenceId._id,
        id: sel.referenceId._id,
        name: sel.referenceId.name,
        label: sel.referenceId.name,
        icon: sel.referenceId.icon,
        color: '#000000',
        isCustom: false,
      })),
  ];

  const baseResponse = {
    entity_id: entity._id,
    name: entity.name,
    email: entity.email,
    contact_no: entity.contact_no,
    address: entity.address,
    images: entity.images,
    opening_time: entity.opening_time,
    closing_time: entity.closing_time,
    status: entity.status,
    keyHighlights,
    weeklyAvailability: entity.weeklyAvailability,
    amenities: entity.amenities.map((a) => ({
      _id: a.amenity?._id,
      title: a.amenity?.title,
      description: a.amenity?.description,
      logo: a.amenity?.logo,
      status: a.status,
    })),
    spacetypes: entity.spacetypes.map((s) => ({
      _id: s.spacetype?._id,
      title: s.spacetype?.title,
      description: s.spacetype?.description,
      logo: s.spacetype?.logo,
      status: s.status,
    })),
    Submitted_at: entity.submitted_at?.createdAt || null,
    referredBy: entity.referredBy,
    referredOn: entity.createdAt,
    owner: entity.owner,
  };

  if (req.user.role === 'referral_partner') {
    baseResponse.activity_status = entity.activity_status;
    baseResponse.audit_status = entity.audit_status;
  }
  if (req.user.role === 'professional') {
    baseResponse.currentStatus =
      entity.currentStatus || getCurrentStatus(entity.opening_time, entity.closing_time);

    baseResponse.mockReview = entity.mockReview || {
      rating: 0,
      totalReviews: 0,
      reviews: [],
    };

    baseResponse.openingHours = `${entity.opening_time} - ${entity.closing_time}`;
  }

  success(res, 200, 'Entity fetched', { data: baseResponse });
});

exports.updateProfile = asyncErrorHandler(async function (req, res) {
  const { role, user_id, entity_id } = req.user;
  let updateData = { ...req.body };
  let updatedProfile; // Declare updatedProfile here

  if (role.toLowerCase() === 'professional') {
    if (!isValidObjectId(user_id)) {
      return error(res, 400, 'Invalid User ID.');
    }
    const updatedUser = await User.findByIdAndUpdate(
      user_id,
      { $set: updateData },
      { new: true, runValidators: true },
    ).select('-password -otp -otpExpiry -refreshToken');

    if (!updatedUser) {
      return error(res, 404, 'User not found.');
    }

    return success(res, 200, 'Professional Profile Updated Successfully', {
      user: {
        id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        contact_no: updatedUser.contact_no,
        profile_img: updatedUser.profile_img,
        role: updatedUser.role,
        isNewUser: updatedUser.isNewUser,
        status: updatedUser.status,
        createdAt: updatedUser.createdAt,
        updatedAt: updatedUser.updatedAt,
      },
    });
  } else if (['organisation', 'entity_manager'].includes(role)) {
    const id = req.params.id || entity_id;

    if (!isValidObjectId(id)) {
      return error(res, 400, 'Invalid Entity ID.');
    }

    if ('isNewUser' in updateData) {
      const entity = await Entity.findById(id).select('owner');
      if (!entity) {
        return error(res, 401, 'Entity not found.');
      }
      await User.findByIdAndUpdate(entity.owner, {
        $set: { isNewUser: req.body.isNewUser },
      });
      delete updateData.isNewUser;
    }

    if (req.body.images !== undefined) {
      updateData.images = req.body.images;
    }
    if (Array.isArray(req.body.keyHighlights)) {
      const highlights = req.body.keyHighlights;
      const processedHighlights = [];
      const adminHighlightOps = [];

      for (const highlight of highlights) {
        const isCustom = !!highlight.isCustom;

        if (isCustom) {
          processedHighlights.push({
            _id:
              highlight._id && mongoose.Types.ObjectId.isValid(highlight._id)
                ? highlight._id
                : new mongoose.Types.ObjectId(),
            name: highlight.name?.trim() || highlight.label?.trim() || 'Custom Highlight',
            label: highlight.label?.trim() || highlight.name?.trim() || 'Custom Highlight',
            icon: highlight.icon || 'Star',
            color: highlight.color || '#000000',
            isCustom: true,
            entityId: id,
            createdBy: highlight.createdBy || user_id || id,
            createdAt: highlight.createdAt || new Date(),
            updatedAt: new Date(),
          });
        } else {
          const adminHighlightId = highlight.id || highlight._id;
          if (adminHighlightId) {
            adminHighlightOps.push(
              (async () => {
                const exists = await KeyHighlight.findOne({
                  entityId: id,
                  referenceId: adminHighlightId,
                });

                if (!exists) {
                  const adminHighlight = await KeyHighlight.findById(adminHighlightId);
                  if (adminHighlight) {
                    const newSelection = new KeyHighlight({
                      name: adminHighlight.name,
                      icon: adminHighlight.icon,
                      createdBy: user_id || id,
                      entityId: id,
                      referenceId: adminHighlightId,
                    });
                    await newSelection.save();
                  }
                }
              })(),
            );
          }

          processedHighlights.push({
            id: highlight.id || highlight._id,
            label: highlight.label || highlight.name || 'Admin Highlight',
            icon: highlight.icon || 'Star',
            color: highlight.color || '#000000',
            isCustom: false,
          });
        }
      }

      await Promise.all(adminHighlightOps);
      updateData.keyHighlights = processedHighlights;
    }

    updatedProfile = await Entity.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true },
    )
      .populate('owner')
      .populate('amenities')
      .populate('spacetypes')
      .populate('tables');

    if (!updatedProfile) {
      return error(res, 404, 'Entity not found.');
    }

    const entityObj = updatedProfile.toObject();
    delete entityObj.bookings;
    delete entityObj.customers;

    return success(res, 200, 'Entity Updated Successfully', { data: entityObj });
  } else {
    return error(res, 403, 'Your role is not allowed to update profile here.');
  }
});

/**
 * @description Updates the opening and closing times and status for an entity.
 * @route PUT /api/entities/timing
 * @param {object} req - The request object containing the updated opening_time, closing_time, and status.
 * @param {object} res - The response object.
 */
exports.updateEntityTiming = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id; // Assuming user is authenticated and user ID is available in req.user
  const { opening_time, closing_time, status } = req.body;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const updatedUser = await User.findByIdAndUpdate(
    userId,
    { opening_time, closing_time, status },
    { new: true },
  );
  success(res, 200, 'Entity timings updated successfully', { data: updatedUser });
});
/**
 * @description Retrieves all entities with filtering and pagination options, typically for administrative use.
 * @route GET /api/entities
 * @param {object} req - The request object containing query parameters for pagination (page, limit), filtering (status, search).
 * @param {object} res - The response object.
 */
exports.getAllEntities = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, status, search } = req.query;

  let query = {};
  if (status) {
    query.status = status;
  }
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
      { address: { $regex: search, $options: 'i' } },
    ];
  }

  const skip = (page - 1) * limit;

  const entities = await Entity.find(query).skip(skip).limit(limit).exec();

  const totalEntities = await Entity.countDocuments(query);

  success(res, 200, 'Successfully fetched entities', {
    currentPage: page,
    totalPages: Math.ceil(totalEntities / limit),
    totalEntities,
    data: entities,
  });
});
/**
 * @description Approves or rejects an entity, updating its status.
 * This is an administrative action.
 * @route PUT /api/entities/:entityId/status
 * @param {object} req - The request object containing the entity ID in params and the new status in body.
 * @param {object} res - The response object.
 */
exports.approveRejectEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { status } = req.body;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID format');
  }

  if (!status || !['Approved', 'Rejected', 'Pending'].includes(status)) {
    return error(res, 400, 'Invalid status provided.');
  }

  const entity = await Entity.findByIdAndUpdate(entityId, { status }, { new: true });

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, `Entity status updated to ${status} successfully`, { data: entity });
});
/**
 * @description Deletes an entity by its ID. This is an administrative action.
 * @route DELETE /api/entities/:entityId
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.deleteEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID format');
  }

  const entity = await Entity.findByIdAndDelete(entityId);

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, 'Entity deleted successfully');
});

exports.entityVerification = asyncErrorHandler(async function (req, res) {
  // Early check for empty body
  if (!req.body || Object.keys(req.body).length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Request body is empty. Please provide required fields.',
      error: 'Empty request body',
    });
  }

  const entityId = req.body.entityId;
  const entity = await Entity.findById(entityId);
  if (!entity) {
    return res.status(404).json({
      success: false,
      message: 'Entity not found',
    });
  }

  const results = [];
  let fileIndex = 0;

  // Iterate over all keys from body
  for (const key of Object.keys(req.body)) {
    // --- Handle Amenity images ---
    if (key.startsWith('amenity_')) {
      const amenityId = req.body[key];
      const file = req.files[fileIndex++];
      if (!file) continue;

      try {
        const amenityDoc = await MasterData.findById(amenityId).select('value description');
        const amenityTitle = amenityDoc ? amenityDoc.value : 'amenity image';

        const imageUrl = await uploadFileToS3(file);

        const bedrockResponse = await invokeBedrockImageAnalysis(
          imageUrl,
          process.env.BEDROCK_VISION_MODEL_ID,
          {
            type: 'amenity',
            title: amenityTitle,
            extraInstructions:
              'Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.',
          },
        );

        const isVerified = bedrockResponse?.isVerified === true;
        const isRejected = !isVerified;

        let verificationReason = '';
        if (bedrockResponse?.verificationDetails) {
          if (typeof bedrockResponse.verificationDetails === 'string') {
            verificationReason = bedrockResponse.verificationDetails;
          } else if (bedrockResponse.verificationDetails.reason) {
            verificationReason = bedrockResponse.verificationDetails.reason;
          } else if (bedrockResponse.verificationDetails.text) {
            verificationReason = bedrockResponse.verificationDetails.text;
          } else {
            try {
              const nested = bedrockResponse.verificationDetails;
              if (nested.rawResponse?.output?.message?.content?.[0]?.text) {
                verificationReason = nested.rawResponse.output.message.content[0].text.trim();
              } else {
                verificationReason = JSON.stringify(nested);
              }
            } catch (e) {
              verificationReason = JSON.stringify(bedrockResponse.verificationDetails);
            }
          }
        }

        entity.amenities.push({
          amenity: amenityId,
          status: isRejected ? 'Rejected' : 'Approved',
          isVerified: isVerified,
          imageUrl: imageUrl,
          verificationResult: verificationReason,
        });

        results.push({
          type: 'amenity',
          amenityId,
          title: amenityTitle,
          imageUrl,
          verificationDetails: verificationReason,
          status: isRejected ? 'Rejected' : 'Approved',
          isVerified: isVerified,
          bedrockVerified: bedrockResponse?.isVerified === true,
        });
      } catch (err) {
        results.push({
          type: 'amenity',
          amenityId,
          error: err.message,
          status: 'Error',
          isVerified: false,
        });
      }

      // --- Handle SpaceType images ---
    } else if (key.startsWith('spaceType_')) {
      const spaceTypeId = req.body[key];
      const file = req.files[fileIndex++];
      if (!file) continue;

      try {
        const spaceTypeDoc = await MasterData.findById(spaceTypeId).select('value description');
        const spaceTypeTitle = spaceTypeDoc ? spaceTypeDoc.value : 'space type image';

        const imageUrl = await uploadFileToS3(file);

        const bedrockResponse = await invokeBedrockImageAnalysis(
          imageUrl,
          process.env.BEDROCK_VISION_MODEL_ID,
          {
            type: 'space type',
            title: spaceTypeTitle,
          },
        );

        const isVerified = bedrockResponse?.isVerified === true;
        const isRejected = !isVerified;

        let verificationReason = '';
        if (bedrockResponse?.verificationDetails) {
          if (typeof bedrockResponse.verificationDetails === 'string') {
            verificationReason = bedrockResponse.verificationDetails;
          } else if (bedrockResponse.verificationDetails.reason) {
            verificationReason = bedrockResponse.verificationDetails.reason;
          } else if (bedrockResponse.verificationDetails.text) {
            verificationReason = bedrockResponse.verificationDetails.text;
          } else {
            try {
              const nested = bedrockResponse.verificationDetails;
              if (nested.rawResponse?.output?.message?.content?.[0]?.text) {
                verificationReason = nested.rawResponse.output.message.content[0].text.trim();
              } else {
                verificationReason = JSON.stringify(nested);
              }
            } catch (e) {
              verificationReason = JSON.stringify(bedrockResponse.verificationDetails);
            }
          }
        }

        entity.spacetypes.push({
          spacetype: spaceTypeId,
          status: isRejected ? 'Rejected' : 'Approved',
          imageUrl: imageUrl,
          isVerified: isVerified,
        });

        results.push({
          type: 'spaceType',
          spaceTypeId,
          title: spaceTypeTitle,
          imageUrl,
          verificationDetails: verificationReason,
          status: isRejected ? 'Rejected' : 'Approved',
          isVerified: isVerified,
          bedrockVerified: bedrockResponse?.isVerified === true,
        });
      } catch (err) {
        results.push({
          type: 'spaceType',
          spaceTypeId,
          error: err.message,
          status: 'Error',
          isVerified: false,
        });
      }
    }
  }

  // --- Save entity ---
  try {
    await entity.save({ validateBeforeSave: false });
  } catch (saveError) {
    return res.status(500).json({
      success: false,
      message: 'Failed to save entity',
      error: saveError.message,
      results,
    });
  }

  const hasErrors = results.some((r) => r.error);
  const successCount = results.filter((r) => !r.error).length;

  return res.status(hasErrors ? 207 : 200).json({
    success: !hasErrors,
    message: hasErrors
      ? `Partially completed: ${successCount}/${results.length} processed`
      : 'All images uploaded and verified successfully',
    data: results,
    summary: {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    },
  });
});
