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
  // ✅ Check admin role
  if (!checkRole(req.user.role, ['admin'])) {
    return error(res, 403, 'Access denied. Admin privileges required.');
  }

  // Pagination
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  // Extract query parameters
  const {
    fromDate,
    toDate,
    entity_name,
    status,
    activity_status,
    audit_status,
  } = req.query;

  // Build query object dynamically
  const query = {};


  query.isDeleted = { $ne: true };
  // Date filters
  if (fromDate && toDate) {
    query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
  } else if (fromDate) {
    query.createdAt = { $gte: new Date(fromDate) };
  } else if (toDate) {
    query.createdAt = { $lte: new Date(toDate) };
  }

  // Optional filters
  if (entity_name) query.name = { $regex: entity_name, $options: 'i' };
  if (status) query.status = status;
  if (activity_status) query.activity_status = activity_status;
  if (audit_status) query.audit_status = audit_status;

  // Fetch entities with population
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
      .populate({
        path: 'feedback',
        select: 'feedbackText ratings createdAt',
        populate: { path: 'userId', select: 'name email' },
        options: { sort: { createdAt: -1 } },
      })
      .skip(skip)
      .limit(limit)
      .lean(),
    Entity.countDocuments(query),
  ]);

  const totalPages = Math.ceil(total / limit);

  return success(res, 200, 'All entities fetched successfully', {
    data: entities,
    pagination: {
      total,
      totalPages,
      currentPage: page,
      itemsPerPage: limit,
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
      const amenityIds = amenities.map(id => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'amenities.amenity': { $in: amenityIds } });
    }

    if (spacetypes.length > 0) {
      const spacetypeIds = spacetypes.map(id => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'spacetypes.spacetype': { $in: spacetypeIds } });
    }

    if (orConditions.length > 0) {
      query.$or = orConditions;
    }

    const [entities, total] = await Promise.all([
      Entity.find(query)
        .populate({
          path: 'amenities.amenity',
          select: '_id type value description icon isActive createdAt',
        })
        .populate({
          path: 'spacetypes.spacetype',
          select: '_id type value description icon isActive createdAt',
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
        .populate({
          path: 'feedback',
          select: 'feedbackText ratings createdAt',
          populate: {
            path: 'userId',
            select: 'name email profileImage',
          },
          options: { sort: { createdAt: -1 } },
        })
        .select(
          'name email contact_no address location images status activity_status audit_status opening_time closing_time weeklyAvailability keyHighlights mockReview verification gst pricePerHour',
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Entity.countDocuments(query),
    ]);

    const formattedEntities = entities.map(entity => {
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
          true
        );
      }
      //Prepare feedback & mockReview calculation
      const feedbacks = Array.isArray(entity.feedback) ? entity.feedback : [];
      
      // Calculate rating from feedback
      let totalRating = 0;
      let ratingCount = 0;
      
      feedbacks.forEach(feedback => {
        if (feedback.ratings && typeof feedback.ratings === 'object') {
          const ratingValues = Object.values(feedback.ratings).filter(v => typeof v === 'number' && v > 0);
          if (ratingValues.length > 0) {
            const avgRating = ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length;
            totalRating += avgRating;
            ratingCount++;
          }
        }
      });

      const averageRating = ratingCount > 0 ? totalRating / ratingCount : 0;

<<<<<<< HEAD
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
=======
      const mockReview = {
        totalReviews: feedbacks.length,
        rating: parseFloat(averageRating.toFixed(2)), // Round to 2 decimal places
        reviews: feedbacks.map(f => ({
          user: f.userId
            ? { _id: f.userId._id, name: f.userId.name, profileImage: f.userId.profileImage }
            : null,
          feedbackText: f.feedbackText,
          ratings: f.ratings,
          createdAt: f.createdAt,
        })),
      };

      return {
        location: entity.location,
        _id: entity._id,
        name: entity.name,
        address: entity.address || { _id: null, street: '', city: '', state: '', country: '' },
>>>>>>> c10e49d5e2d8b6b08e6695f5d1a1bc509748fa89
        email: entity.email,
        contact_no: entity.contact_no,
        status: entity.status || 'Closed',
        tables: (entity.tables || []).map(t => ({
          _id: t._id,
          table_no: t.table_no,
          occupancy: t.occupancy,
          isAvailable: t.isAvailable,
          entity: t.entity,
        })),
        images: entity.images || [],
        amenities: (entity.amenities || []).map(a => ({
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
        })),
        spacetypes: (entity.spacetypes || []).map(s => ({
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
        })),
        weeklyAvailability: entity.weeklyAvailability || {},
        keyHighlights: entity.keyHighlights || [],
        mockReview: mockReview, // Now contains correct calculated rating
        verification: entity.verification || { isVerified: false, verificationResult: null, uploadedAt: null },
        activity_status: entity.activity_status || 'Inactive',
        audit_status: entity.audit_status || 'Pending',
        currentStatus: currentStatus,
        distance: distance,
        pricePerHour: entity.pricePerHour || 0,
        feedback: feedbacks,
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
  const entityId = req.params.id;
  if (!entityId) {
    return error(res, 400, 'Entity ID is required');
  }

  // Pagination for feedback
  const feedbackPage = parseInt(req.query.feedbackPage) || 1;
  const feedbackLimit = parseInt(req.query.feedbackLimit) || 5;
  const feedbackSkip = (feedbackPage - 1) * feedbackLimit;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  // First get the entity with basic info
  const entity = await Entity.findById(entityId)
    .populate(
      'amenities.amenity',
      '_id type value description icon isActive createdAt',
    )
    .populate(
      'spacetypes.spacetype',
      '_id type value description icon isActive createdAt',
    )
    .populate({
      path: 'feedback',
      populate: [
        {
          path: 'userId',
          select: 'name email profileImage',
        },
        {
          path: 'replies',
          populate: {
            path: 'userId',
            select: 'name email profileImage role',
          },
        },
      ],
      select: 'feedbackText ratings userId bookingId createdAt replies',
      options: { sort: { createdAt: -1 } },
    })
    .populate('address')
    .populate('bookings')
    .populate('owner')
    .populate({
      path: 'tables',
      select: 'table_no occupancy isAvailable',
    })
    .select('+pricePerHour');

  // Calculate total available seats and prepare tables data
<<<<<<< HEAD
  let totalAvailableSeats = 0;
  const tables = [];

  if (entity.tables && entity.tables.length > 0) {
    entity.tables.forEach(table => {
      if (table.isAvailable) {
        totalAvailableSeats += table.occupancy || 0;
      }
      tables.push({
        _id: table._id,
        table_no: table.table_no,
        occupancy: table.occupancy,
        isAvailable: table.isAvailable
      });
=======
 let totalAvailableSeats = 0;
let totalSeats = 0;
const tables = [];

if (entity.tables && entity.tables.length > 0) {
  entity.tables.forEach(table => {
    const occupancy = table.occupancy || 0;
    totalSeats += occupancy; // sum of all seats
    if (table.isAvailable) {
      totalAvailableSeats += occupancy; // only available ones
    }
    tables.push({
      _id: table._id,
      table_no: table.table_no,
      occupancy: occupancy,
      isAvailable: table.isAvailable
>>>>>>> c10e49d5e2d8b6b08e6695f5d1a1bc509748fa89
    });
  });
}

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
  // Calculate rating from feedback
  const feedbacks = Array.isArray(entity.feedback) ? entity.feedback : [];
  let totalRating = 0;
  let ratingCount = 0;
  
  feedbacks.forEach(feedback => {
    if (feedback.ratings && typeof feedback.ratings === 'object') {
      const ratingValues = Object.values(feedback.ratings).filter(v => typeof v === 'number' && v > 0);
      if (ratingValues.length > 0) {
        const avgRating = ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length;
        totalRating += avgRating;
        ratingCount++;
      }
    }
  });

  const averageRating = ratingCount > 0 ? totalRating / ratingCount : 0;

  const mockReview = {
    totalReviews: feedbacks.length,
    rating: parseFloat(averageRating.toFixed(2)), // Round to 2 decimal places
    reviews: feedbacks.map(f => ({
      id: f._id,
      userId: f.userId,
      feedbackText: f.feedbackText,
      ratings: f.ratings,
      createdAt: f.createdAt,
      replies: f.replies,
    })),
  };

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
    totalAvailableSeats: totalAvailableSeats,
    tables: tables,
    pricePerHour: entity.pricePerHour || 0,
    keyHighlights,
    weeklyAvailability: entity.weeklyAvailability,
    amenities: entity.amenities.map((a) => ({
      _id: a.amenity?._id,
      type: a.amenity?.type,
      value: a.amenity?.value,
      description: a.amenity?.description,
      icon: a.amenity?.icon,
      isActive: a.amenity?.isActive,
      createdAt: a.amenity?.createdAt,
      status: a.status || 'Pending',
      verificationResult: a.verificationResult,
      imageUrl: a.imageUrl, // Only include actual image URL, no fallback to icon
    })),
    spacetypes: entity.spacetypes.map((s) => ({
      _id: s.spacetype?._id,
      type: s.spacetype?.type,
      value: s.spacetype?.value,
      description: s.spacetype?.description,
      icon: s.spacetype?.icon,
      isActive: s.spacetype?.isActive,
      createdAt: s.spacetype?.createdAt,
      status: s.status || 'Pending',
      verificationResult: s.verificationResult,
      imageUrl: s.imageUrl, // Only include actual image URL, no fallback to icon
    })),
    gst: entity.gst, // Include the entire GST object
    Submitted_at: entity.submitted_at?.createdAt || null,
    referredBy: entity.referredBy,
    referredOn: entity.createdAt,
    owner: entity.owner,
    mockReview: mockReview,
  };

  // Add opening hours to response
  baseResponse.openingHours = `${entity.opening_time} - ${entity.closing_time}`;
  baseResponse.totalSeats = totalSeats;
  baseResponse.totalAvailableSeats = totalAvailableSeats;

  // Add current status based on opening/closing time
  baseResponse.currentStatus = getEntityTimeStatus(entity.opening_time, entity.closing_time);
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
      .populate('amenities.amenity')
      .populate('spacetypes.spacetype')
      .populate('tables')
      .select('+pricePerHour');

    if (!updatedProfile) {
      return error(res, 404, 'Entity not found.');
    }

    const entityObj = updatedProfile.toObject();
    delete entityObj.bookings;
    delete entityObj.customers;

    // Ensure pricePerHour is included in the response
    if (updateData.pricePerHour !== undefined) {
      entityObj.pricePerHour = parseFloat(updateData.pricePerHour);
    }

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
  const { id: entityId } = req.params; // Assuming entityId is passed in params
  const { opening_time, closing_time, status } = req.body;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const updatedEntity = await Entity.findByIdAndUpdate(
    entityId,
    { opening_time, closing_time, status },
    { new: true, runValidators: true },
  );

  if (!updatedEntity) {
    return error(res, 404, 'Entity not found.');
  }

  success(res, 200, 'Entity timings updated successfully', { data: updatedEntity });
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

  const entity = await Entity.findByIdAndUpdate(entityId, { audit_status: status }, { new: true });

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  success(res, 200, `Entity status updated to ${status} successfully`, { data: entity });
});

exports.addRemoveAmenity = asyncErrorHandler(async (req, res) => {
  const { id, amenityId } = req.params;

  if (!isValidObjectId(id) || !isValidObjectId(amenityId)) {
    return error(res, 400, 'Invalid Entity ID or Amenity ID.');
  }

  const entity = await Entity.findById(id);
  if (!entity) {
    return error(res, 404, 'Entity not found.');
  }

  const amenityIndex = entity.amenities.findIndex((a) => a.amenity.toString() === amenityId);
  let message;

  if (amenityIndex > -1) {
    // Amenity exists, remove it
    entity.amenities.splice(amenityIndex, 1);
    message = 'Amenity removed successfully.';
  } else {
    // Amenity does not exist, add it with default status 'Pending'
    entity.amenities.push({
      amenity: amenityId,
      status: 'Pending',
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = 'Amenity added successfully.';
  }

  await entity.save();

  success(res, 200, message, { data: entity });
});

/**
 * @description Toggles the status of a specific space type for an entity.
 * @route PUT /api/entities/:id/spacetypes/:spaceTypeId/status
 * @param {object} req - The request object containing entity ID, space type ID, and new status.
 * @param {object} res - The response object.
 */
exports.addRemoveSpaceType = asyncErrorHandler(async (req, res) => {
  const { id, spaceTypeId } = req.params;

  if (!isValidObjectId(id) || !isValidObjectId(spaceTypeId)) {
    return error(res, 400, 'Invalid Entity ID or Space Type ID.');
  }

  const entity = await Entity.findById(id);
  if (!entity) {
    return error(res, 404, 'Entity not found.');
  }

  const spaceTypeIndex = entity.spacetypes.findIndex((s) => s.spacetype.toString() === spaceTypeId);
  let message;

  if (spaceTypeIndex > -1) {
    // SpaceType exists, remove it
    entity.spacetypes.splice(spaceTypeIndex, 1);
    message = 'Space Type removed successfully.';
  } else {
    // SpaceType does not exist, add it with default status 'Pending'
    entity.spacetypes.push({
      spacetype: spaceTypeId,
      status: 'Pending',
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = 'Space Type added successfully.';
  }

  await entity.save();

  success(res, 200, message, { data: entity });
});

/**
 * @description Deletes an entity by its ID. This is an administrative action. * @route DELETE /api/entities/:entityId
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.deleteEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID format');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) return error(res, 404, 'Entity not found');
  if (entity.isDeleted) return error(res, 400, 'Entity is already deleted');

  entity.isDeleted = true;
  await entity.save();

  success(res, 200, 'Entity soft deleted successfully', { id: entity._id, name: entity.name });
});




exports.entityVerification = asyncErrorHandler(async function (req, res) {
  const { entityId, verifications } = req.body;

  if (!entityId || !verifications || !Array.isArray(verifications)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid request body. Expected entityId and verifications array.',
    });
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return res.status(404).json({
      success: false,
      message: 'Entity not found',
    });
  }

  const results = [];

  for (const verificationItem of verifications) {
    const { type, id, imageUrl, gstNumber } = verificationItem;

    if (!imageUrl) {
      results.push({
        type,
        id,
        error: 'Missing imageUrl',
        status: 'Error',
        isVerified: false,
      });
      continue;
    }

    try {
      let title = '';
      let extraInstructions = '';
      let updateField = '';
      let itemToUpdate = null;

      if (type === 'amenity') {
        const amenityDoc = await MasterData.findById(id).select('value description');
        title = amenityDoc ? amenityDoc.value : 'amenity image';
        extraInstructions =
          'Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.';
        updateField = 'amenities';
        itemToUpdate = entity.amenities.find((a) => a.amenity.toString() === id);
      } else if (type === 'spaceType') {
        const spaceTypeDoc = await MasterData.findById(id).select('value description');
        title = spaceTypeDoc ? spaceTypeDoc.value : 'space type image';
        updateField = 'spacetypes';
        itemToUpdate = entity.spacetypes.find((s) => s.spacetype.toString() === id);
      } else if (type === 'gst') {
        title = 'GST Certificate';
        updateField = 'gst';
        // GST is handled differently, no itemToUpdate in an array
      } else {
        results.push({
          type,
          id,
          error: 'Unknown verification type',
          status: 'Error',
          isVerified: false,
        });
        continue;
      }

      let verificationReason = '';

      let isVerified = false;

      let isRejected = false;

      let bedrockResponse = null; // Declare bedrockResponse here

      if (type === 'gst') {
        // For GST, we don't use Bedrock image analysis

        isVerified = true; // Assume verified if uploaded

        verificationReason = 'GST certificate uploaded. Manual verification may be required.';
      } else {
        bedrockResponse = await invokeBedrockImageAnalysis(
          imageUrl,

          process.env.BEDROCK_VISION_MODEL_ID,

          {
            type,

            title,

            extraInstructions,
          },
        );

        isVerified = bedrockResponse?.isVerified === true;

        isRejected = !isVerified;

        if (
          bedrockResponse?.verificationResults?.rawResponse?.output?.message?.content?.[0]?.text
        ) {
          verificationReason =
            bedrockResponse.verificationResults.rawResponse.output.message.content[0].text.trim();
        } else if (bedrockResponse?.verificationResults?.error) {
          verificationReason = `Bedrock Error: ${bedrockResponse.verificationResults.error}`;
        } else {
          verificationReason = 'Could not determine verification reason from Bedrock response.';
        }
      }

      // Ensure verificationReason is always a string
      verificationReason = verificationReason || '';

      // Update entity document based on verification type
      if (type === 'amenity' && itemToUpdate) {
        itemToUpdate.status = isRejected ? 'Rejected' : 'Approved';
        itemToUpdate.isVerified = isVerified;
        itemToUpdate.imageUrl = imageUrl;
        itemToUpdate.verificationResult = verificationReason;
      } else if (type === 'spaceType' && itemToUpdate) {
        itemToUpdate.status = isRejected ? 'Rejected' : 'Approved';
        itemToUpdate.isVerified = isVerified;
        itemToUpdate.imageUrl = imageUrl;
        itemToUpdate.verificationResult = verificationReason;
      } else if (type === 'gst') {
        entity.gst.gstNumber = gstNumber;
        entity.gst.fileUrl = imageUrl; // Use fileUrl as per model, but still receive imageUrl from frontend
        entity.gst.status = isRejected ? 'Rejected' : 'Approved';
        entity.gst.verificationResult = verificationReason;
        entity.gst.isVerified = isVerified;
        entity.gst.uploadedAt = new Date();
      }

      results.push({
        type,
        id,
        title,
        imageUrl,
        verificationDetails: verificationReason,
        status: isRejected ? 'Rejected' : 'Approved',
        isVerified: isVerified,
        bedrockVerified: bedrockResponse ? bedrockResponse.isVerified === true : false,
      });
    } catch (err) {
      console.error(`Verification failed for ${type} ${id}:`, err);
      results.push({
        type,
        id,
        error: err.message,
        status: 'Error',
        isVerified: false,
      });
    }
  }

  // --- Save entity ---
  try {
    await entity.save({ validateBeforeSave: false });
  } catch (saveError) {
    console.error('Failed to save entity after verification:', saveError);
    return res.status(500).json({
      success: false,
      message: 'Failed to save entity after verification',
      error: saveError.message,
      results,
    });
  }

  const hasErrors = results.some((r) => r.status === 'Error');
  const successCount = results.filter((r) => r.status !== 'Error').length;

  return res.status(hasErrors ? 207 : 200).json({
    success: !hasErrors,
    message: hasErrors
      ? `Partially completed: ${successCount}/${results.length} processed`
      : 'All items processed successfully',
    data: results,
    summary: {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    },
  });
});
