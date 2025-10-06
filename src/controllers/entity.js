// controllers/restaurantController.js
const Menu = require("../models/Menu");
const MasterData = require("../models/masterData");
const User = require("../models/user");
const Entity = require("../models/entity");
const KeyHighlight = require("../models/keyhiglights");
const Table = require("../models/tables");
const Address = require("../models/address"); // Import Address model
const Feedback = require("../models/feedback"); // Import Feedback model
const mongoose = require("mongoose");
const multer = require("multer");
const { invokeBedrockImageAnalysis } = require("../services/bedrockService");
require("dotenv").config();
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const {
  checkRole,
  isValidObjectId,
  validateRequiredFields,
  geocodeAddress,
} = require("../utils/validationHelpers");

//multer Config
const storage = multer.memoryStorage();
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = ["image/jpeg", "image/jpg", "image/png"];

  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error("Invalid file format. Only jpeg, jpg, and png are allowed"),
      false,
    );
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
  if (!checkRole(req.user.role, ["admin"])) {
    return error(res, 403, "Access denied. Admin privileges required.");
  }
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const {
    fromDate,
    toDate,
    entity_name,
    status,
    activity_status,
    audit_status,
  } = req.query;
  const query = {};
  if (fromDate && toDate) {
    query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
  } else if (fromDate) {
    query.createdAt = { $gte: new Date(fromDate) };
  } else if (toDate) {
    query.createdAt = { $lte: new Date(toDate) };
  }

  if (entity_name) query.name = { $regex: entity_name, $options: "i" };
  if (status) query.status = status;
  if (activity_status) query.activity_status = activity_status;
  if (audit_status) query.audit_status = audit_status;

  const [entities, total] = await Promise.all([
    Entity.find(query)
      .populate("amenities.amenity")
      .populate("spacetypes.spacetype")
      .populate("owner", "name email")
      .populate("referredBy", "name email")
      .populate({
        path: "tables",
        select: "table_no occupancy available_seats isAvailable",
      })
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    Entity.countDocuments(query),
  ]);

  const totalPages = Math.ceil(total / parseInt(limit));

  success(res, 200, "All entities fetched successfully", {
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
    name,
    email,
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
    address, // Renamed to avoid conflict with geocodeAddress parameter
  } = req.body;

  if (role === "referral_partner") {
    const existingEntity = await Entity.findOne({ email });
    if (existingEntity) {
      return error(res, 400, "An entity with this email already exists");
    }
  }

  const validationError = validateRequiredFields(req.body, ["name", "email"]); // Removed 'address' from required fields
  if (validationError) {
    return error(res, 400, validationError);
  }

  let addressId = null;
  if (
    address &&
    typeof address === "object" &&
    Object.keys(address).length > 0
  ) {
    const newAddress = new Address(address);
    await newAddress.save();
    addressId = newAddress._id;
  } else {
    return error(
      res,
      400,
      "Address data is required and must be an object with address components.",
    );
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
    address: addressId, // Link the Address ID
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
    keyHighlights: keyHighlight, // Directly assign keyHighlight
    mockReview: mockReview, // Directly assign mockReview
    currentStatus: currentStatus || "Closed",
    allowIndividualBooking,
  });

  if (role === "referral_partner") {
    newEntity.referredBy = user_id;
  } else if (role === "entity_manager") {
    newEntity.owner = user_id;
  } else {
    return error(res, 403, "Unauthorized access. Role not supported.");
  }

  // location handling - using GeoJSON format [longitude, latitude]
  if (location && location.lat !== undefined && location.lng !== undefined) {
    newEntity.location = {
      type: "Point",
      coordinates: [parseFloat(location.lng), parseFloat(location.lat)],
    };
  }

  await newEntity.save();

  success(res, 201, "Entity added successfully", { data: newEntity });
});

exports.getEntity = asyncErrorHandler(async function (req, res) {
  try {
    const page = parseInt(req.body.page) || 1;
    const limit = parseInt(req.body.limit) || 10;
    const skip = (page - 1) * limit;

    // Extract all possible filter parameters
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
      spacetypes: spacetypesParam
    } = req.body;

    // Parse amenities and spacetypes from comma-separated strings to arrays if needed
    const amenities = Array.isArray(amenitiesParam) 
      ? amenitiesParam 
      : (amenitiesParam && typeof amenitiesParam === 'string' ? amenitiesParam.split(",").filter(Boolean) : []);
      
    const spacetypes = Array.isArray(spacetypesParam) 
      ? spacetypesParam 
      : (spacetypesParam && typeof spacetypesParam === 'string' ? spacetypesParam.split(",").filter(Boolean) : []);

    // Base query with only AND conditions
    const query = { status: { $ne: 'deleted' } }; // Exclude deleted entities by default

    // Date range filter (always AND with other conditions)
    if (fromDate || toDate) {
      query.createdAt = {};
      if (fromDate) query.createdAt.$gte = new Date(fromDate);
      if (toDate) query.createdAt.$lte = new Date(toDate);
    }

    // Time-based filters (always AND with other conditions)
    if (opening_time) query.opening_time = { $lte: opening_time };
    if (closing_time) query.closing_time = { $gte: closing_time };

    // Build OR conditions for searchable fields
    const orConditions = [];

    // Add text search to OR conditions if provided
    if (search) {
      orConditions.push(
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { 'address.formattedAddress': { $regex: search, $options: 'i' } }
      );
    }

    // Add entity_name to OR conditions if provided
    if (entity_name) {
      orConditions.push({ name: { $regex: entity_name, $options: "i" } });
    }

    // Add status filters to OR conditions if provided
    if (status) orConditions.push({ status: status });
    if (activity_status) orConditions.push({ activity_status: activity_status });
    if (audit_status) orConditions.push({ audit_status: audit_status });
    
    // Add amenities to OR conditions if provided
    if (amenities.length > 0) {
      const amenityIds = amenities.map(id => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'amenities.amenity': { $in: amenityIds } });
    }

    // Add spacetypes to OR conditions if provided
    if (spacetypes.length > 0) {
      const spacetypeIds = spacetypes.map(id => new mongoose.Types.ObjectId(id));
      orConditions.push({ 'spacetypes.spacetype': { $in: spacetypeIds } });
    }

    // Add OR conditions to the query if any exist
    if (orConditions.length > 0) {
      query.$or = orConditions;
    }

    // Fetch data with pagination
    const [entities, total] = await Promise.all([
      Entity.find(query)
        .populate({
          path: 'amenities.amenity',
          select: '_id type value description icon isActive'
        })
        .populate({
          path: 'spacetypes.spacetype',
          select: '_id type value description icon isActive'
        })
        .populate({
          path: 'tables',
          select: '_id table_no occupancy available_seats isAvailable entity',
          match: { isActive: true }
        })
        .populate({
          path: 'address',
          select: 'formattedAddress location street city state country postalCode'
        })
        .select('name email contact_no address images status activity_status audit_status opening_time closing_time weeklyAvailability keyHighlights mockReview verification')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Entity.countDocuments(query),
    ]);

    // Format the response
    const formattedEntities = entities.map((entity) => {
      const currentStatus = getCurrentStatus(entity.opening_time, entity.closing_time);
      
      // Format location
      const location = entity.address?.location
      
      // Format tables
      const tables = (entity.tables || []).map(table => ({
        _id: table._id,
        table_no: table.table_no,
        occupancy: table.occupancy,
        isAvailable: table.isAvailable,
        entity: table.entity
      }));

      // Format amenities
      const formattedAmenities = (entity.amenities || []).map(a => ({
        amenity: a.amenity ? {
          _id: a.amenity._id,
          type: a.amenity.type,
          value: a.amenity.value,
          description: a.amenity.description,
          icon: a.amenity.icon,
          isActive: a.amenity.isActive
        } : null,
        status: a.status || 'Pending',
        isVerified: a.isVerified || false,
        imageUrl: a.imageUrl || null,
        verificationResult: a.verificationResult || null,
        _id: a._id
      }));

      // Format space types
      const formattedSpacetypes = (entity.spacetypes || []).map(s => ({
        spacetype: s.spacetype ? {
          _id: s.spacetype._id,
          type: s.spacetype.type,
          value: s.spacetype.value,
          description: s.spacetype.description,
          icon: s.spacetype.icon,
          isActive: s.spacetype.isActive
        } : null,
        status: s.status || 'Pending',
        imageUrl: s.imageUrl || null,
        isVerified: s.isVerified || false,
        verificationResult: s.verificationResult || null,
        _id: s._id
      }));

      // Format the response to match getRecommendedEntity structure
      const response = {
        location: entity.address?.location,
        _id: entity._id,
        name: entity.name,
        address: entity.address ? {
          _id: entity.address._id,
          street: entity.address.street || '',
          city: entity.address.city || '',
          state: entity.address.state || '',
          country: entity.address.country || ''
        } : {
          _id: null,
          street: '',
          city: '',
          state: '',
          country: ''
        },
        email: entity.email,
        contact_no: entity.contact_no,
        status: entity.status || 'Closed',
        tables: tables,
        images: entity.images || [],
        amenities: formattedAmenities,
        spacetypes: formattedSpacetypes,
        weeklyAvailability: entity.weeklyAvailability || {
          Monday: { open: "09:00", close: "18:00", status: "Open" },
          Tuesday: { open: "09:00", close: "18:00", status: "Open" },
          Wednesday: { open: "09:00", close: "18:00", status: "Open" },
          Thursday: { open: "09:00", close: "18:00", status: "Open" },
          Friday: { open: "09:00", close: "18:00", status: "Open" },
          Saturday: { open: "09:00", close: "18:00", status: "Closed" },
          Sunday: { open: "09:00", close: "18:00", status: "Closed" }
        },
        keyHighlights: entity.keyHighlights || [],
        mockReview: entity.mockReview || {
          rating: 0,
          totalReviews: 0,
          reviews: []
        },
        verification: entity.verification || {
          isVerified: false,
          verificationResult: null,
          uploadedAt: null
        },
        activity_status: entity.activity_status || 'Inactive',
        audit_status: entity.audit_status || 'Pending',
        currentStatus: currentStatus,
      };

      return response;
    });

    // Calculate pagination info
    const totalPages = Math.ceil(total / limit);

    // Return the response
    return success(res, 200, 'Entities fetched successfully', {
      data: formattedEntities,
      pagination: {
        total,
        totalPages,
        currentPage: page,
        itemsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1
      }
    });
  } catch (err) {
    console.error('Error in getEntity:', err);
    return error(res, 500, 'Failed to fetch entities. Please try again later.');
  }
});
exports.getEntityById = asyncErrorHandler(async function (req, res) {
  const entityId = req.params.id;
  
  if (!entityId) {
    return error(res, 400, "Entity ID is required.");
  }

  if (!isValidObjectId(entityId)) {
    return error(res, 400, "Invalid Entity ID.");
  }

  const entity = await Entity.findById(entityId)
    .populate("amenities.amenity", "_id title description logo")
    .populate("spacetypes.spacetype", "_id title description logo")
    .populate("owner", "name email"); // Only get necessary owner fields

  if (!entity) {
    return error(res, 404, "Entity not found");
  }

  const adminHighlights = await KeyHighlight.find({
    entityId,
    referenceId: { $ne: null },
  }).populate("referenceId", "_id name icon");

  const keyHighlights = [
    ...(entity.keyHighlights || [])
      .filter((h) => h.isCustom)
      .map((h) => formatHighlight(h, true)),
    ...adminHighlights
      .filter((sel) => sel.referenceId)
      .map((sel) => ({
        _id: sel.referenceId._id,
        id: sel.referenceId._id,
        name: sel.referenceId.name,
        label: sel.referenceId.name,
        icon: sel.referenceId.icon,
        color: "#000000",
        isCustom: false,
      })),
  ];

  // Public response object - only include non-sensitive data
  const response = {
    entity_id: entity._id,
    name: entity.name,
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
      isVerified: a.isVerified,
      imageUrl: a.imageUrl,
    })),
    spacetypes: entity.spacetypes.map((s) => ({
      _id: s.spacetype?._id,
      title: s.spacetype?.title,
      description: s.spacetype?.description,
      logo: s.spacetype?.logo,
      status: s.status,
      isVerified: s.isVerified,
      imageUrl: s.imageUrl,
    })),
    openingHours: `${entity.opening_time} - ${entity.closing_time}`,
    // Add mock review data for public access
    mockReview: {
      rating: entity.mockReview?.rating || 0,
      totalReviews: entity.mockReview?.totalReviews || 0,
      reviews: entity.mockReview?.reviews || [],
    }
  };

  // Only include owner info if it's public or if the user is authenticated
  if (entity.isOwnerPublic && entity.owner) {
    response.owner = {
      name: entity.owner.name,
      // Don't include sensitive owner details
    };
  }

  success(res, 200, "Entity fetched successfully", { data: response });
});
exports.updateProfile = asyncErrorHandler(async function (req, res) {
  const { role, user_id, entity_id } = req.user;
  let updateData = { ...req.body };
  let updatedProfile; // Declare updatedProfile here

  if (role.toLowerCase() === "professional") {
    if (!isValidObjectId(user_id)) {
      return error(res, 400, "Invalid User ID.");
    }
    const updatedUser = await User.findByIdAndUpdate(
      user_id,
      { $set: updateData },
      { new: true, runValidators: true },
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
      },
    });
  } else if (["organisation", "entity_manager"].includes(role)) {
    const id = req.params.id || entity_id;

    if (!isValidObjectId(id)) {
      return error(res, 400, "Invalid Entity ID.");
    }

    const entityToUpdate = await Entity.findById(id);
    if (!entityToUpdate) {
      return error(res, 404, "Entity not found.");
    }

    if ("isNewUser" in updateData) {
      await User.findByIdAndUpdate(entityToUpdate.owner, {
        $set: { isNewUser: req.body.isNewUser },
      });
      delete updateData.isNewUser;
    }

    // Handle address update
    if (
      updateData.address &&
      typeof updateData.address === "object" &&
      Object.keys(updateData.address).length > 0
    ) {
      let addressDoc;
      if (entityToUpdate.address) {
        // If entity already has an address, update it
        addressDoc = await Address.findByIdAndUpdate(
          entityToUpdate.address,
          updateData.address,
          { new: true, runValidators: true },
        );
      } else {
        // If no address linked, create a new one
        addressDoc = new Address(updateData.address);
        await addressDoc.save();
      }
      updateData.address = addressDoc._id; // Link the new/updated address ID
    } else if (updateData.address === null) {
      // If address is explicitly set to null, unlink it and potentially delete the old address
      if (entityToUpdate.address) {
        await Address.findByIdAndDelete(entityToUpdate.address);
      }
      updateData.address = null;
    }
    // Remove address from updateData to prevent direct update on Entity model
    if ("address" in updateData && typeof updateData.address !== "object") {
      // Check if it's not the original object
      delete updateData.address;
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
                  const adminHighlight =
                    await KeyHighlight.findById(adminHighlightId);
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
      { new: true, runValidators: true },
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

    return success(res, 200, "Entity Updated Successfully", {
      data: entityObj,
    });
  } else {
    return error(res, 403, "Your role is not allowed to update profile here.");
  }
});

/**
 * @description Updates the opening and closing times and status for an entity.
 * @route PUT /api/entities/timing
 * @param {object} req - The request object containing the updated opening_time, closing_time, and status.
 * @param {object} res - The response object.
 */
exports.updateEntityTiming = asyncErrorHandler(async (req, res) => {
  const { opening_time, closing_time, status } = req.body;
  const { role, _id: userId, entity_id: userEntityId } = req.user; // Destructure user info

  let targetEntityId;

  // Determine the entity ID based on the route and user role
  if (req.params.id) {
    // This path is likely for admin to update any entity
    if (!checkRole(role, ["admin"])) {
      return error(
        res,
        403,
        "Access denied. Admin privileges required to update other entities.",
      );
    }
    targetEntityId = req.params.id;
  } else if (userEntityId) {
    // This path is for entity_manager/organisation to update their own entity
    if (!checkRole(role, ["organisation", "entity_manager"])) {
      return error(
        res,
        403,
        "Access denied. Only organisation or entity manager can update their entity timing.",
      );
    }
    targetEntityId = userEntityId;
  } else {
    return error(
      res,
      400,
      "Entity ID not provided or user not associated with an entity.",
    );
  }

  if (!isValidObjectId(targetEntityId)) {
    return error(res, 400, "Invalid Entity ID.");
  }

  const updatedEntity = await Entity.findByIdAndUpdate(
    targetEntityId,
    { opening_time, closing_time, status },
    { new: true, runValidators: true }, // Add runValidators for schema validation
  );

  if (!updatedEntity) {
    return error(res, 404, "Entity not found.");
  }

  success(res, 200, "Entity timings updated successfully", {
    data: updatedEntity,
  });
});

/**
 * @description Toggles the status of a specific amenity for an entity.
 * @route PUT /api/entities/:id/amenities/:amenityId/status
 * @param {object} req - The request object containing entity ID, amenity ID, and new status.
 * @param {object} res - The response object.
 */
exports.addRemoveAmenity = asyncErrorHandler(async (req, res) => {
  const { id, amenityId } = req.params;

  if (!isValidObjectId(id) || !isValidObjectId(amenityId)) {
    return error(res, 400, "Invalid Entity ID or Amenity ID.");
  }

  const entity = await Entity.findById(id);
  if (!entity) {
    return error(res, 404, "Entity not found.");
  }

  const amenityIndex = entity.amenities.findIndex(
    (a) => a.amenity.toString() === amenityId,
  );
  let message;

  if (amenityIndex > -1) {
    // Amenity exists, remove it
    entity.amenities.splice(amenityIndex, 1);
    message = "Amenity removed successfully.";
  } else {
    // Amenity does not exist, add it with default status 'Pending'
    entity.amenities.push({
      amenity: amenityId,
      status: "Pending",
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = "Amenity added successfully.";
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
    return error(res, 400, "Invalid Entity ID or Space Type ID.");
  }

  const entity = await Entity.findById(id);
  if (!entity) {
    return error(res, 404, "Entity not found.");
  }

  const spaceTypeIndex = entity.spacetypes.findIndex(
    (s) => s.spacetype.toString() === spaceTypeId,
  );
  let message;

  if (spaceTypeIndex > -1) {
    // SpaceType exists, remove it
    entity.spacetypes.splice(spaceTypeIndex, 1);
    message = "Space Type removed successfully.";
  } else {
    // SpaceType does not exist, add it with default status 'Pending'
    entity.spacetypes.push({
      spacetype: spaceTypeId,
      status: "Pending",
      isVerified: false,
      imageUrl: null,
      verificationResult: null,
    });
    message = "Space Type added successfully.";
  }

  await entity.save();

  success(res, 200, message, { data: entity });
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

  if (!status || !["Approved", "Rejected", "Pending"].includes(status)) {
    return error(res, 400, "Invalid status provided.");
  }

  const entity = await Entity.findByIdAndUpdate(
    entityId,
    { status },
    { new: true },
  );

  if (!entity) {
    return error(res, 404, "Entity not found");
  }

  success(res, 200, `Entity status updated to ${status} successfully`, entity);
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

/**
 * @description Creates a new event for an entity. (Placeholder for feature gating)
 * This is a premium feature available to Pro and Enterprise tiers.
 * @route POST /api/entities/:entityId/events
 * @access Private (Pro/Enterprise Venues)
 */
exports.createEvent = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const { eventName, date, description } = req.body;

  // In a real implementation, you would create an Event model and save the new event.
  // For now, we just confirm that the feature-gated endpoint was reached.

  success(res, 201, "Event created successfully (feature access granted)", {
    entityId,
    eventName,
    date,
    description,
  });
});

exports.entityVerification = asyncErrorHandler(async (req, res) => {
  const { entityId, verifications } = req.body;

  if (
    !entityId ||
    !verifications ||
    !Array.isArray(verifications) ||
    verifications.length === 0
  ) {
    return error(
      res,
      400,
      "Invalid request body. 'entityId' and 'verifications' array are required.",
    );
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, "Entity not found.");
  }

  const results = [];

  // Collect all unique amenity and spaceType IDs for batch fetching
  const amenityIds = new Set();
  const spaceTypeIds = new Set();
  for (const verification of verifications) {
    if (verification.type === "amenity" && verification.id) {
      amenityIds.add(verification.id);
    } else if (verification.type === "spaceType" && verification.id) {
      spaceTypeIds.add(verification.id);
    }
  }

  const masterDataDocs = await MasterData.find({
    _id: { $in: [...amenityIds, ...spaceTypeIds] },
  }).select("value description");

  const masterDataMap = new Map();
  masterDataDocs.forEach((doc) => masterDataMap.set(doc._id.toString(), doc));

  for (const verification of verifications) {
    const { type, id, imageUrl, gstNumber } = verification;

    if (!type || !imageUrl) {
      results.push({
        type: type || "unknown",
        error: "Missing 'type' or 'imageUrl' in verification object.",
        status: "Error",
        isVerified: false,
      });
      continue;
    }

    try {
      let verificationContext = {};
      let docTitle = "";
      let updateField = {};

      switch (type) {
        case "amenity": {
          if (!id)
            throw new Error("Amenity ID is required for amenity verification.");
          const amenityDoc = masterDataMap.get(id);
          docTitle = amenityDoc ? amenityDoc.value : "amenity image";
          verificationContext = {
            type: "amenity",
            title: docTitle,
            extraInstructions:
              "Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.",
          };
          break;
        }
        case "spaceType": {
          if (!id)
            throw new Error(
              "SpaceType ID is required for spaceType verification.",
            );
          const spaceTypeDoc = masterDataMap.get(id);
          docTitle = spaceTypeDoc ? spaceTypeDoc.value : "space type image";
          verificationContext = { type: "spaceTypes", title: docTitle };
          break;
        }
        case "gst":
          if (!gstNumber)
            throw new Error("GST Number is required for GST verification.");
          docTitle = "GST Certificate";
          verificationContext = { type: "gstNumber", title: docTitle };
          break;
        default:
          throw new Error(`Unsupported verification type: ${type}`);
      }

      const bedrockResponse = await invokeBedrockImageAnalysis(
        imageUrl,
        process.env.BEDROCK_VISION_MODEL_ID,
        verificationContext,
      );

      const isVerified = bedrockResponse?.isVerified === true;
      const verificationReason =
        bedrockResponse?.verificationResults?.reason || "Verification complete";
      console.log("Bedrock Response:", bedrockResponse);
      const status = isVerified ? "Approved" : "Rejected";

      if (type === "amenity") {
        const existingAmenityIndex = entity.amenities.findIndex(
          (a) => a.amenity.toString() === id,
        );
        if (existingAmenityIndex > -1) {
          entity.amenities[existingAmenityIndex] = {
            ...entity.amenities[existingAmenityIndex],
            amenity: id,
            status: status,
            isVerified: isVerified,
            imageUrl: imageUrl,
            verificationResult: verificationReason,
          };
        } else {
          entity.amenities.push({
            amenity: id,
            status: status,
            isVerified: isVerified,
            imageUrl: imageUrl,
            verificationResult: verificationReason,
          });
        }
      } else if (type === "spaceType") {
        const existingSpaceTypeIndex = entity.spacetypes.findIndex(
          (s) => s.spacetype.toString() === id,
        );
        if (existingSpaceTypeIndex > -1) {
          entity.spacetypes[existingSpaceTypeIndex] = {
            ...entity.spacetypes[existingSpaceTypeIndex],
            spacetype: id,
            status: status,
            imageUrl: imageUrl,
            isVerified: isVerified,
            verificationResult: verificationReason,
          };
        } else {
          entity.spacetypes.push({
            spacetype: id,
            status: status,
            imageUrl: imageUrl,
            isVerified: isVerified,
            verificationResult: verificationReason,
          });
        }
      } else if (type === "gst") {
        entity.gst = {
          gstNumber: gstNumber,
          fileUrl: imageUrl,
          status: status,
          isVerified: isVerified,
          verificationResult: verificationReason,
          uploadedAt: new Date(),
        };
      }

      results.push({
        type: type,
        id: id || gstNumber,
        title: docTitle,
        imageUrl: imageUrl,
        verificationResults: verificationReason,
        status: status,
        isVerified: isVerified,
        bedrockVerified: isVerified,
      });
    } catch (err) {
      results.push({
        type: type,
        id: verification.id || verification.gstNumber,
        error: err.message,
        status: "Error",
        isVerified: false,
        imageUrl: imageUrl,
      });
    }
  }

  try {
    await entity.save({ validateBeforeSave: false });
  } catch (saveError) {
    return error(res, 500, "Failed to save entity", {
      error: saveError.message,
      results,
    });
  }

  const hasErrors = results.some((r) => r.status === "Error");
  const successCount = results.filter((r) => r.status !== "Error").length;

  return res.status(hasErrors ? 207 : 200).json({
    success: !hasErrors,
    message: hasErrors
      ? `Partially completed: ${successCount}/${results.length} processed`
      : "All verifications processed successfully",
    data: results,
    summary: {
      total: results.length,
      successful: successCount,
      failed: results.length - successCount,
    },
  });
});
