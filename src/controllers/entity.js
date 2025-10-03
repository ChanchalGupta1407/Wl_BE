// controllers/restaurantController.js
const Menu = require('../models/Menu');
const MasterData = require('../models/masterData');
const User = require('../models/user');
const Entity = require("../models/entity");
const KeyHighlight = require("../models/keyhiglights");
const Table = require("../models/tables");
const Address = require("../models/address"); // Import Address model
const Feedback = require("../models/feedback"); // Import Feedback model
const mongoose = require("mongoose");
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
    name, email, contact_no,
    opening_time, closing_time, status,
    amenities, spacetypes, tables, bookings,
    customers, images, referredBy, keyHighlight,
    mockReview, currentStatus, weeklyAvailability,
    location,
    address: addressData // Renamed to avoid conflict with geocodeAddress parameter
  } = req.body;

  if (role === 'referral_partner') {
    const existingEntity = await Entity.findOne({ email });
    if (existingEntity) {
      return error(res, 400, 'An entity with this email already exists');
    }
  }

  const validationError = validateRequiredFields(req.body, ['name', 'email']); // Removed 'address' from required fields
  if (validationError) {
    return error(res, 400, validationError);
  }

  let addressId = null;
  if (addressData && typeof addressData === 'object' && Object.keys(addressData).length > 0) {
    const newAddress = new Address(addressData);
    await newAddress.save();
    addressId = newAddress._id;
  } else {
    return error(res, 400, 'Address data is required and must be an object with address components.');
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
      // Use the full address string for geocoding if structured address is not available
      const fullAddressString = `${addressData.street}, ${addressData.city}, ${addressData.state}, ${addressData.pincode}, ${addressData.country}`;
      const geo = await geocodeAddress(fullAddressString);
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

  const { fromDate, toDate, entity_name, status, activity_status, audit_status, opening_time, closing_time, search } = req.query;
  let { amenities, spacetypes } = req.query;

  // Parse amenities and spacetypes from comma-separated strings to arrays
  if (amenities && typeof amenities === 'string') {
    amenities = amenities.split(',');
  }
  if (spacetypes && typeof spacetypes === 'string') {
    spacetypes = spacetypes.split(',');
  }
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
      // Assuming address is stored as a string or can be searched this way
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

  // Removed the inefficient post-query filtering and mapping for amenities and spacetypes
  // The query itself should handle the filtering.
  // The mapping for tables can remain if it's just reformatting.
  entities = entities.map(entity => {
    const formattedAmenities = entity.amenities ? entity.amenities.map(a => ({
      _id: a.amenity?._id || null,
      value: a.amenity?.value || null,
      description: a.amenity?.description || null,
      icon: a.amenity?.icon || null,
      status: a.status || null,
      isVerified: a.isVerified || false,
      imageUrl: a.imageUrl || null
    })) : [];

    const formattedSpacetypes = entity.spacetypes ? entity.spacetypes.map(s => ({
      _id: s.spacetype?._id || null,
      value: s.spacetype?.value || null,
      description: s.spacetype?.description || null,
      icon: s.spacetype?.icon || null,
      status: s.status || null,
      isVerified: s.isVerified || false,
      imageUrl: s.imageUrl || null
    })) : [];

    const formattedTables = entity.tables ? entity.tables.map(t => ({
      _id: t._id || null,
      table_no: t.table_no || null,
      occupancy: t.occupancy || 0,
      available_seats: t.available_seats || 0,
      isAvailable: t.isAvailable || false
    })) : [];

    return {
      _id: entity._id || null,
      name: entity.name || null,
      email: entity.email || null,
      contact_no: entity.contact_no || null,
      address: entity.address || null, // Assuming address is populated or just the ID
      images: entity.images || [],
      opening_time: entity.opening_time || null,
      closing_time: entity.closing_time || null,
      status: entity.status || null,
      activity_status: entity.activity_status || null,
      audit_status: entity.audit_status || null,
      referredBy: entity.referredBy || null,
      owner: entity.owner || null,
      createdAt: entity.createdAt || null,
      updatedAt: entity.updatedAt || null,
      weeklyAvailability: entity.weeklyAvailability || [],
      keyHighlights: entity.keyHighlights || [],
      mockReview: entity.mockReview || { rating: 0, totalReviews: 0, reviews: [] },
      currentStatus: entity.currentStatus || getCurrentStatus(entity.opening_time, entity.closing_time),
      allowIndividualBooking: entity.allowIndividualBooking || false,
      gst: entity.gst || { gstNumber: null, fileUrl: null, status: null, isVerified: false, verificationResult: null, uploadedAt: null },
      amenities: formattedAmenities,
      spacetypes: formattedSpacetypes,
      tables: formattedTables,
    };
  });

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
      isVerified: a.isVerified,
      imageUrl: a.imageUrl
    })),
    spacetypes: entity.spacetypes.map(s => ({
      _id: s.spacetype?._id,
      title: s.spacetype?.title,
      description: s.spacetype?.description,
      logo: s.spacetype?.logo,
      status: s.status,
      isVerified: s.isVerified,
      imageUrl: s.imageUrl
    })),
    Submitted_at: entity.submitted_at?.createdAt || null,
    referredBy: entity.referredBy,
    referredOn: entity.createdAt,
    owner: entity.owner,
    gst_number: entity.gst?.gstNumber,
    gst_certificate_url: entity.gst?.fileUrl,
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
    if (updateData.address && typeof updateData.address === 'object' && Object.keys(updateData.address).length > 0) {
      let addressDoc;
      if (entityToUpdate.address) {
        // If entity already has an address, update it
        addressDoc = await Address.findByIdAndUpdate(
          entityToUpdate.address,
          updateData.address,
          { new: true, runValidators: true }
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
    if ('address' in updateData && typeof updateData.address !== 'object') { // Check if it's not the original object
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
    if (!checkRole(role, ['admin'])) {
      return error(res, 403, 'Access denied. Admin privileges required to update other entities.');
    }
    targetEntityId = req.params.id;
  } else if (userEntityId) {
    // This path is for entity_manager/organisation to update their own entity
    if (!checkRole(role, ['organisation', 'entity_manager'])) {
      return error(res, 403, 'Access denied. Only organisation or entity manager can update their entity timing.');
    }
    targetEntityId = userEntityId;
  } else {
    return error(res, 400, 'Entity ID not provided or user not associated with an entity.');
  }

  if (!isValidObjectId(targetEntityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const updatedEntity = await Entity.findByIdAndUpdate(
    targetEntityId,
    { opening_time, closing_time, status },
    { new: true, runValidators: true } // Add runValidators for schema validation
  );

  if (!updatedEntity) {
    return error(res, 404, 'Entity not found.');
  }

  success(res, 200, 'Entity timings updated successfully', { data: updatedEntity });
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
    return error(res, 400, 'Invalid Entity ID or Amenity ID.');
  }

  const entity = await Entity.findById(id);
  if (!entity) {
    return error(res, 404, 'Entity not found.');
  }

  const amenityIndex = entity.amenities.findIndex(a => a.amenity.toString() === amenityId);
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

  const spaceTypeIndex = entity.spacetypes.findIndex(s => s.spacetype.toString() === spaceTypeId);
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
    description
  });
});



exports.entityVerification = asyncErrorHandler(async (req, res) => {
  const { entityId, verifications } = req.body;

  if (!entityId || !verifications || !Array.isArray(verifications) || verifications.length === 0) {
    return error(res, 400, "Invalid request body. 'entityId' and 'verifications' array are required.");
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
        case "amenity":
          {
            if (!id) throw new Error("Amenity ID is required for amenity verification.");
            const amenityDoc = masterDataMap.get(id);
            docTitle = amenityDoc ? amenityDoc.value : "amenity image";
            verificationContext = {
              type: "amenity",
              title: docTitle,
              extraInstructions: "Treat related equipment (like Wi-Fi routers or modems) as valid representations of Free Wi-Fi if they clearly indicate the amenity.",
            };
            break;
          }
        case "spaceType":
          {
            if (!id) throw new Error("SpaceType ID is required for spaceType verification.");
            const spaceTypeDoc = masterDataMap.get(id);
            docTitle = spaceTypeDoc ? spaceTypeDoc.value : "space type image";
            verificationContext = { type: "spaceTypes", title: docTitle };
            break;
          }
        case "gst":
          if (!gstNumber) throw new Error("GST Number is required for GST verification.");
          docTitle = "GST Certificate";
          verificationContext = { type: "gstNumber", title: docTitle };
          break;
        default:
          throw new Error(`Unsupported verification type: ${type}`);
      }

      const bedrockResponse = await invokeBedrockImageAnalysis(
        imageUrl,
        process.env.BEDROCK_VISION_MODEL_ID,
        verificationContext
      );

      const isVerified = bedrockResponse?.isVerified === true;
      const verificationReason = bedrockResponse?.verificationResults?.reason || "Verification complete";
      console.log("Bedrock Response:", bedrockResponse);
      const status = isVerified ? "Approved" : "Rejected";

      if (type === "amenity") {
        const existingAmenityIndex = entity.amenities.findIndex(a => a.amenity.toString() === id);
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
        const existingSpaceTypeIndex = entity.spacetypes.findIndex(s => s.spacetype.toString() === id);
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

