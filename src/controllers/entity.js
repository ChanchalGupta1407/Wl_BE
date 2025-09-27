// controllers/restaurantController.js
const Menu = require('../models/Menu');
const MasterData = require('../models/MasterData');
const User = require('../models/user');
const Entity = require("../models/entity");
const KeyHighlight = require("../models/keyhiglights");
const Table = require("../models/tables");
const mongoose = require("mongoose");
const { uploadFileToS3 } = require("../utils/s3Uploader");
const multer = require("multer");
const { invokeBedrockImageAnalysis } = require("../services/bedrockService");
require("dotenv").config();
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { checkRole, isValidObjectId, validateRequiredFields, geocodeAddress } = require('../utils/validationHelpers');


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
        select: 'table_no occupancy available_seats isAvailable'
      })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Entity.countDocuments(query)
  ]);

  const totalPages = Math.ceil(total / parseInt(limit));

  success(res, 200, 'All entities fetched successfully', {
    data: entities,
    pagination: {
      total,
      totalPages,
      currentPage: page,
      itemsPerPage: parseInt(limit)
    }
  });
});
const formatHighlight = (highlight, isCustom = true) => ({
  _id: highlight._id,
  id: highlight._id,
  name: highlight.name || highlight.label,
  label: highlight.label || highlight.name,
  icon: highlight.icon || "Star",
  color: highlight.color || "#000000",
  isCustom,
});

// Check current status
const getCurrentStatus = (opening_time, closing_time) => {
  if (!opening_time || !closing_time) return "Closed";

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // If stored as Date objects, extract time parts
  const openDate = new Date(opening_time);
  const closeDate = new Date(closing_time);

  const openMinutes = openDate.getHours() * 60 + openDate.getMinutes();
  const closeMinutes = closeDate.getHours() * 60 + closeDate.getMinutes();

  return currentMinutes >= openMinutes && currentMinutes <= closeMinutes
    ? "Open"
    : "Closed";
};

// Admin Entity Management
exports.addEntity = asyncErrorHandler(async function (req, res) {
  const { role, user_id } = req.user;
  const {
    name, email, address, contact_no,
    opening_time, closing_time, status,
    amenities, spacetypes, tables, bookings,
    customers, images, referredBy, keyHighlight,
    mockReview, currentStatus, weeklyAvailability,
    location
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
    allowIndividualBooking = populatedTables.some(t => t.seats <= 2);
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
    currentStatus: currentStatus || "Closed",
    allowIndividualBooking
  });

  if (role === "referral_partner") {
    newEntity.referredBy = user_id;
  } else if (role === "entity_manager") {
    newEntity.owner = user_id;
  } else {
    return error(res, 403, "Unauthorized access. Role not supported.");
  }

  // location handling
  if (location && location.lat !== undefined && location.lng !== undefined) {
    newEntity.location = {
      type: "Point",
      coordinates: [location.lng, location.lat]
    };
  } else {
    try {
      const geo = await geocodeAddress(address);
      if (geo && geo.lat !== undefined && geo.lng !== undefined) {
        newEntity.location = {
          type: "Point",
          coordinates: [geo.lng, geo.lat]
        };
      } else {
        newEntity.location = {
          type: "Point",
          coordinates: [75.7873, 26.9124]
        };
      }
    } catch (err) {
      newEntity.location = {
        type: "Point",
        coordinates: [75.7873, 26.9124]
      };
    }
  }

  await newEntity.save();

  success(res, 201, "Entity added successfully", { data: newEntity });
});

exports.searchEntities = asyncErrorHandler(async function (req, res) {
  const { search } = req.query;
  const { role, user_id } = req.user;

  if (!checkRole(role, ["professional"])) {
    return error(res, 403, "Access denied. Only professional users can search entities.");
  }

  if (!search || search.trim().length === 0) {
    return error(res, 400, "Search query is required");
  }

  const query = {
    activity_status: 'Deactive',
    audit_status: 'Pending',
    name: { $regex: search.trim(), $options: "i" }
  };
  let entities = await Entity.find(query)
    .limit(10)
    .lean();

  success(res, 200, "Search results fetched successfully", { data: entities });
});

exports.getEntity = asyncErrorHandler(async function (req, res) {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const { fromDate, toDate, entity_name } = req.query;
  const { amenities, spacetypes, status, activity_status, audit_status, opening_time, closing_time, search } = req.body;
  const { role, user_id } = req.user;

  const query = {};

  if (role === "referral_partner") {
    if (!isValidObjectId(user_id)) {
      return error(res, 400, 'Invalid User ID.');
    }
    query.referredBy = user_id;
  }
  else if (role === "entity_manager") {
    if (!isValidObjectId(user_id)) {
      return error(res, 400, 'Invalid User ID.');
    }
    query.owner = user_id;
  }
  if (fromDate && toDate) query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
  else if (fromDate) query.createdAt = { $gte: new Date(fromDate) };
  else if (toDate) query.createdAt = { $lte: new Date(toDate) };
  if (entity_name) query.name = { $regex: entity_name, $options: "i" };

  if (role === "referral_partner" && status) {
    query.audit_status = status;
  }

  if (role === "professional") {
    query.activity_status = 'Deactive';
    query.audit_status = 'Pending';

    if (amenities?.length > 0) {
      query.amenities = {
        $exists: true,
        $not: { $size: 0 },
        $all: amenities.map(id => {
          if (!isValidObjectId(id)) {
            throw new Error('Invalid Amenity ID provided.');
          }
          return {
            $elemMatch: {
              amenity: new mongoose.Types.ObjectId(id),
              status: 'Pending'
            }
          };
        })
      };
    }

    if (spacetypes?.length > 0) {
      query.spacetypes = {
        $exists: true,
        $not: { $size: 0 },
        $all: spacetypes.map(id => {
          if (!isValidObjectId(id)) {
            throw new Error('Invalid SpaceType ID provided.');
          }
          return {
            $elemMatch: {
              spacetype: new mongoose.Types.ObjectId(id),
              status: 'Pending'
            }
          };
        })
      };
    }

    if (status) query.status = status;
    if (activity_status) query.activity_status = activity_status;
    if (audit_status) query.audit_status = audit_status;

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { address: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } }
      ];
    }

    if (opening_time) query.opening_time = { $lte: opening_time };
    if (closing_time) query.closing_time = { $gte: closing_time };
  }

  let entities = await Entity.find(query)
    .populate('amenities.amenity')
    .populate('spacetypes.spacetype')
    .populate({
      path: 'tables',
      model: 'Table',
      select: 'table_no occupancy available_seats isAvailable'
    })

    .skip(skip)
    .limit(parseInt(limit))
    .lean();
  entities = entities.map(entity => {
    return {
      ...entity,
      amenities: entity.amenities
        .filter(a => a.status === 'Pending' && (!amenities || amenities.includes(a.amenity?._id.toString())))
        .map(a => ({
          _id: a.amenity?._id,
          title: a.amenity?.title,
          description: a.amenity?.description,
          logo: a.amenity?.logo,
          status: a.status
        })),
      spacetypes: entity.spacetypes
        .filter(s => s.status === 'Pending' && (!spacetypes || spacetypes.includes(s.spacetype?._id.toString())))
        .map(s => ({
          _id: s.spacetype?._id,
          title: s.spacetype?.title,
          description: s.spacetype?.description,
          logo: s.spacetype?.logo,
          status: s.status
        })),
      tables: entity.tables.map(t => ({
        _id: t._id,
        table_no: t.table_no,
        occupancy: t.occupancy,
        available_seats: t.available_seats,
        isAvailable: t.isAvailable
      })),
    };
  });


  if (amenities?.length > 0 || spacetypes?.length > 0) {
    entities = entities.filter(entity => {
      const hasAmenities = amenities?.length > 0 ? entity.amenities.length > 0 : true;
      const hasSpacetypes = spacetypes?.length > 0 ? entity.spacetypes.length > 0 : true;
      return hasAmenities && hasSpacetypes;
    });
  }

  const totalDocuments = await Entity.countDocuments(query);
  const totalPages = Math.ceil(totalDocuments / parseInt(limit));

  success(res, 200, "Entities fetched successfully", {
    data: entities,
    totalDocuments,
    totalPages,
    currentPage: parseInt(page),
    bookingsPerPage: parseInt(limit)
  });
});

exports.getEntityById = asyncErrorHandler(async function (req, res) {
  let entityId;

  if (req.user.role === "entity_manager") {
    entityId = req.user.entity_id;
    if (req.params.id && req.params.id !== req.user.entity_id.toString()) {
      return error(res, 403, "Access denied. Entity Manager can only access their own entity.");
    }
  } else {
    entityId = req.params.id || req.user.entity_id;
  }

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const entity = await Entity.findById(entityId)
    .populate("amenities.amenity", "_id title description logo")
    .populate("spacetypes.spacetype", "_id title description logo")
    .populate("bookings")
    .populate("owner");

  if (!entity) {
    return error(res, 404, "Entity not found");
  }

  const adminHighlights = await KeyHighlight.find({
    entityId,
    referenceId: { $ne: null },
  }).populate("referenceId", "_id name icon");

  const keyHighlights = [
    ...(entity.keyHighlights || [])
      .filter(h => h.isCustom)
      .map(h => formatHighlight(h, true)),

    ...adminHighlights
      .filter(sel => sel.referenceId)
      .map(sel => ({
        _id: sel.referenceId._id,
        id: sel.referenceId._id,
        name: sel.referenceId.name,
        label: sel.referenceId.name,
        icon: sel.referenceId.icon,
        color: "#000000",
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
    amenities: entity.amenities.map(a => ({
      _id: a.amenity?._id,
      title: a.amenity?.title,
      description: a.amenity?.description,
      logo: a.amenity?.logo,
      status: a.status,
    })),
    spacetypes: entity.spacetypes.map(s => ({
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

  if (req.user.role === "referral_partner") {
    baseResponse.activity_status = entity.activity_status;
    baseResponse.audit_status = entity.audit_status;
  }
  if (req.user.role === "professional") {
    baseResponse.currentStatus =
      entity.currentStatus ||
      getCurrentStatus(entity.opening_time, entity.closing_time);

    baseResponse.mockReview = entity.mockReview || {
      rating: 0,
      totalReviews: 0,
      reviews: [],
    };

    baseResponse.openingHours = `${entity.opening_time} - ${entity.closing_time}`;
  }

  success(res, 200, "Entity fetched", { data: baseResponse });
});


exports.updateProfile = asyncErrorHandler(async function (req, res) {
  const { role, user_id, entity_id } = req.user;
  let updateData = { ...req.body };
  let updatedProfile; // Declare updatedProfile here

  if (role.toLowerCase() === "professional") {
    if (!isValidObjectId(user_id)) {
      return error(res, 400, 'Invalid User ID.');
    }
    const updatedUser = await User.findByIdAndUpdate(
      user_id,
      { $set: updateData },
      { new: true, runValidators: true }
    ).select("-password -otp -otpExpiry -refreshToken");

    if (!updatedUser) {
      return error(res, 404, "User not found.");
    }

    return success(res, 200, "Professional Profile Updated Successfully", {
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
      }
    });
  }

  else if (["organisation", "entity_manager"].includes(role)) {
    const id = req.params.id || entity_id;

    if (!isValidObjectId(id)) {
      return error(res, 400, 'Invalid Entity ID.');
    }

    if ("isNewUser" in updateData) {
      const entity = await Entity.findById(id).select("owner");
      if (!entity) {
        return error(res, 401, "Entity not found.");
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
            name:
              highlight.name?.trim() ||
              highlight.label?.trim() ||
              "Custom Highlight",
            label:
              highlight.label?.trim() ||
              highlight.name?.trim() ||
              "Custom Highlight",
            icon: highlight.icon || "Star",
            color: highlight.color || "#000000",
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
                  const adminHighlight = await KeyHighlight.findById(
                    adminHighlightId
                  );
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
              })()
            );
          }

          processedHighlights.push({
            id: highlight.id || highlight._id,
            label: highlight.label || highlight.name || "Admin Highlight",
            icon: highlight.icon || "Star",
            color: highlight.color || "#000000",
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
      { new: true, runValidators: true }
    )
      .populate("owner")
      .populate("amenities")
      .populate("spacetypes")
      .populate("tables");

    if (!updatedProfile) {
      return error(res, 404, "Entity not found.");
    }

    const entityObj = updatedProfile.toObject();
    delete entityObj.bookings;
    delete entityObj.customers;

    return success(res, 200, "Entity Updated Successfully", { data: entityObj });
  }
  else {
    return error(res, 403, "Your role is not allowed to update profile here.");
  }
});

//Admin Amenity Managment section
/**
 * @description Uploads an image for a specific amenity and associates it with an entity.
 * It performs image analysis using Bedrock to verify the image content.
 * @route POST /api/entities/amenity/upload-image
 * @param {object} req - The request object containing 'entityId', 'amenityId' and the image file.
 * @param {object} res - The response object.
 */
exports.uploadAmenityImageForEntity = asyncErrorHandler(async (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        return error(res, 400, "File size exceeds 5MB limit");
      }

      if (uploadError.message.includes("Invalid file format")) {
        return error(res, 400, uploadError.message);
      }

      return error(res, 400, "File upload error: " + uploadError.message);
    }

    const { entityId, amenityId } = req.body;
    const file = req.file;

    const validationError = validateRequiredFields(req.body, ['entityId', 'amenityId']);
    if (validationError) {
      return error(res, 400, validationError);
    }

    if (!isValidObjectId(entityId) || !isValidObjectId(amenityId)) {
      return error(res, 400, 'Invalid Entity ID or Amenity ID.');
    }

    if (!file) {
      return error(res, 400, "No file uploaded");
    }

    // Find entity
    const entity = await Entity.findById(entityId);
    if (!entity) {
      return error(res, 404, "Entity not found with the provided ID");
    }

    // Validate amenity master data
    const existingAmenity = await MasterData.findOne({ _id: amenityId, type: 'Amenity' });
    if (!existingAmenity) {
      return error(res, 404, "Amenity not found with the provided ID");
    }

    // Validate file format
    const allowedFormats = ["jpeg", "jpg", "png"];
    const fileFormat = file.originalname.split(".").pop().toLowerCase();
    if (!allowedFormats.includes(fileFormat)) {
      return error(res, 400, "Invalid file format. Only jpeg, jpg, and png are allowed");
    }

    const fileUrl = await uploadFileToS3(file);

    let isVerified = false;
    let verificationDetails = "";

    const BEDROCK_VISION_MODEL_ID = process.env.BEDROCK_VISION_MODEL_ID;
    if (!BEDROCK_VISION_MODEL_ID) {
      return error(res, 500, "Bedrock configuration error - Model ID not configured");
    }

    try {
      const bedrockResponse = await invokeBedrockImageAnalysis(
        fileUrl,
        BEDROCK_VISION_MODEL_ID,
        { type: "amenity", title: existingAmenity.title || "amenity image" }
      );

      isVerified = bedrockResponse.isVerified;
      verificationDetails = bedrockResponse.verificationDetails?.rawResponse?.output?.message?.content?.[0]?.text ||
        bedrockResponse.verificationDetails?.reason ||
        "";
    } catch (bedrockError) {
      console.error("Bedrock image analysis failed:", bedrockError);

      isVerified = false;
      verificationDetails = `Error: ${bedrockError.message}`;
    }

    entity.amenities.push({
      amenity: amenityId,
      isVerified,
      verificationDetails,
      status: "Pending",
    });

    await entity.save();

    const responseEntity = entity.toObject();
    if (responseEntity.amenities && responseEntity.amenities.length > 0) {
      responseEntity.amenities.forEach(amenity => {
        delete amenity.imageUrl;
      });
    }

    success(res, 200, "Amenity added to entity successfully", { entity: responseEntity });
  });
});


//User Space management section

/**
 * @description Uploads an image for a specific space type and updates the corresponding master data entry.
 * It performs image analysis using Bedrock to verify the image content.
 * @route POST /api/entities/spacetype/upload-image
 * @param {object} req - The request object containing 'spaceTypeId' and the image file.
 * @param {object} res - The response object.
 */
exports.uploadSpaceTypeImage = asyncErrorHandler(async (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        return error(res, 400, "File size exceeds 5MB limit");
      }
      return error(res, 400, "File upload error: " + uploadError.message);
    }
    const { spaceTypeId } = req.body;
    const file = req.file;

    const validationError = validateRequiredFields(req.body, ['spaceTypeId']);
    if (validationError) {
      return error(res, 400, validationError);
    }

    if (!isValidObjectId(spaceTypeId)) {
      return error(res, 400, 'Invalid SpaceType ID.');
    }

    if (!file) {
      return error(res, 400, "No file uploaded");
    }

    const existingSpace = await MasterData.findOne({ _id: spaceTypeId, type: 'SpaceType' });
    if (!existingSpace) {
      return error(res, 404, "Space type not found with the provided ID");
    }

    const fileUrl = await uploadFileToS3(file);

    let isVerified = false;
    let verificationDetails = {};
    const BEDROCK_VISION_MODEL_ID = process.env.BEDROCK_VISION_MODEL_ID || "anthropic.claude-3-sonnet-20240229-v1:0"; // Placeholder, user to define

    try {
      const bedrockResponse = await invokeBedrockImageAnalysis(fileUrl, BEDROCK_VISION_MODEL_ID, { type: "space type", title: existingSpace.title || "space type image" });
      isVerified = bedrockResponse && bedrockResponse.isSafe; // Assuming a property like 'isSafe'
      verificationDetails = bedrockResponse;
    } catch (bedrockError) {
      console.error("Bedrock image analysis failed for space type:", bedrockError);
      isVerified = false;
      verificationDetails = { error: bedrockError.message, status: "failed_bedrock_analysis" };
    }

    const updatedSpace = await MasterData.findByIdAndUpdate(
      spaceTypeId,
      { icon: fileUrl },
      { new: true }
    );

    success(res, 200, "Space type image updated successfully", {
      fileUrl: fileUrl,
      isVerified: isVerified,
      verificationDetails: verificationDetails,
      data: updatedSpace,
    });
  });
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
    { new: true }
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

  const entities = await Entity.find(query)
    .skip(skip)
    .limit(limit)
    .exec();

  const totalEntities = await Entity.countDocuments(query);

  success(res, 200, "Successfully fetched entities", {
    currentPage: page,
    totalPages: Math.ceil(totalEntities / limit),
    totalEntities,
    data: entities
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
    return error(res, 400, "Invalid Entity ID format");
  }

  if (!status || !['Approved', 'Rejected', 'Pending'].includes(status)) {
    return error(res, 400, "Invalid status provided.");
  }

  const entity = await Entity.findByIdAndUpdate(
    entityId,
    { status },
    { new: true }
  );

  if (!entity) {
    return error(res, 404, "Entity not found");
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
    return error(res, 400, "Invalid Entity ID format");
  }

  const entity = await Entity.findByIdAndDelete(entityId);

  if (!entity) {
    return error(res, 404, "Entity not found");
  }

  success(res, 200, "Entity deleted successfully");
});


exports.verifyAndUploadImage = asyncErrorHandler(async (req, res) => {
  // Early check for empty body
  if (!req.body || Object.keys(req.body).length === 0) {
    return res.status(400).json({
      success: false,
      message: "Request body is empty. Please provide required fields.",
      error: "Empty request body",
    });
  }

  const entityId = req.body.entityId;
  const entity = await Entity.findById(entityId);
  if (!entity) {
    return res.status(404).json({
      success: false,
      message: "Entity not found",
    });
  }

  const results = [];
  let fileIndex = 0;

  // Iterate over all keys from body
  for (const key of Object.keys(req.body)) {
    // --- Handle Amenity images ---
    if (key.startsWith("amenity_")) {
      const amenityId = req.body[key];
      const file = req.files[fileIndex++];
      if (!file) continue;

      try {
        const amenityDoc = await MasterData.findById(amenityId).select("value description");
        const amenityTitle = amenityDoc ? amenityDoc.value : "amenity image";

        const imageUrl = await uploadFileToS3(file);

        const bedrockResponse = await invokeBedrockImageAnalysis(
          imageUrl,
          process.env.BEDROCK_VISION_MODEL_ID,
          {
            type: "amenity",
            title: amenityTitle,
            extraInstructions:
              "Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.",
          }
        );

        const isVerified = bedrockResponse?.isVerified === true;
        const isRejected = !isVerified;

        let verificationReason = "";
        if (bedrockResponse?.verificationDetails) {
          if (typeof bedrockResponse.verificationDetails === "string") {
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
          status: isRejected ? "Rejected" : "Approved",
          isVerified: isVerified,
          imageUrl: imageUrl,
          verificationResult: verificationReason,
        });

        results.push({
          type: "amenity",
          amenityId,
          title: amenityTitle,
          imageUrl,
          verificationDetails: verificationReason,
          status: isRejected ? "Rejected" : "Approved",
          isVerified: isVerified,
          bedrockVerified: bedrockResponse?.isVerified === true,
        });
      } catch (err) {
        results.push({
          type: "amenity",
          amenityId,
          error: err.message,
          status: "Error",
          isVerified: false,
        });
      }

      // --- Handle SpaceType images ---
    } else if (key.startsWith("spaceType_")) {
      const spaceTypeId = req.body[key];
      const file = req.files[fileIndex++];
      if (!file) continue;

      try {
        const spaceTypeDoc = await MasterData.findById(spaceTypeId).select("value description");
        const spaceTypeTitle = spaceTypeDoc ? spaceTypeDoc.value : "space type image";

        const imageUrl = await uploadFileToS3(file);

        const bedrockResponse = await invokeBedrockImageAnalysis(
          imageUrl,
          process.env.BEDROCK_VISION_MODEL_ID,
          {
            type: "space type",
            title: spaceTypeTitle,
          }
        );

        const isVerified = bedrockResponse?.isVerified === true;
        const isRejected = !isVerified;

        let verificationReason = "";
        if (bedrockResponse?.verificationDetails) {
          if (typeof bedrockResponse.verificationDetails === "string") {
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
          status: isRejected ? "Rejected" : "Approved",
          imageUrl: imageUrl,
          isVerified: isVerified,
        });

        results.push({
          type: "spaceType",
          spaceTypeId,
          title: spaceTypeTitle,
          imageUrl,
          verificationDetails: verificationReason,
          status: isRejected ? "Rejected" : "Approved",
          isVerified: isVerified,
          bedrockVerified: bedrockResponse?.isVerified === true,
        });
      } catch (err) {
        results.push({
          type: "spaceType",
          spaceTypeId,
          error: err.message,
          status: "Error",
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
      message: "Failed to save entity",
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
      : "All images uploaded and verified successfully",
    data: results,
    summary: {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    },
  });
});


