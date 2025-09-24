// controllers/restaurantController.js
const Menu = require('../models/Menu');
const Amenity = require('../models/Amenities');
const Space = require('../models/space-types');
const User = require('../models/user');
const Entity = require("../models/entity");
const KeyHighlight = require("../models/keyhiglights");
const mongoose = require("mongoose");
const { uploadFileToS3 } = require("../utils/s3Uploader");
const multer = require("multer");
const { invokeBedrockImageAnalysis } = require("../services/bedrockService");
require("dotenv").config();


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
exports.getAllEntitiesForAdmin = async function (req, res) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ 
        success: false, 
        message: 'Access denied. Admin privileges required.' 
      });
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

    res.status(200).json({
      success: true,
      msg: 'All entities fetched successfully',
      data: entities,
      pagination: {
        total,
        totalPages,
        currentPage: page,
        itemsPerPage: parseInt(limit)
      }
    });
  } catch (error) {
    console.error('Get all entities error:', error);
    res.status(500).json({
      success: false,
      msg: 'Server error',
      error: error.message
    });
  }
};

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
exports.addEntity = async function (req, res) {
  try {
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
        return res.status(400).json({
          success: false,
          message: 'An entity with this email already exists'
        });
      }
    }

    if (!name || !email || !address) {
      return res.status(400).json({
        success: false,
        msg: "Required fields (name, email, address) must be provided."
      });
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
      return res.status(403).json({
        success: false,
        msg: "Unauthorized access. Role not supported."
      });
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

    res.status(201).json({
      success: true,
      msg: "Entity added successfully",
      data: newEntity
    });

  } catch (error) {
    console.error("Add entity error:", error);
    res.status(500).json({ success: false, msg: "Server Error", error: error.message });
  }
};


exports.searchEntities = async function (req, res) {
  try {
    const { search } = req.query;
    const { role, user_id } = req.user;

    if (role !== "professional") {
      return res.status(403).json({
        success: false,
        msg: "Access denied. Only professional users can search entities."
      });
    }

    if (!search || search.trim().length === 0) {
      return res.status(400).json({
        success: false,
        msg: "Search query is required"
      });
    }

    const query = {
      activity_status: 'Deactive',
      audit_status: 'Pending',
      name: { $regex: search.trim(), $options: "i" }
    };
    let entities = await Entity.find(query)
      .limit(10)
      .lean();

    res.status(200).json({
      success: true,
      msg: "Search results fetched successfully",
      data: entities
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      msg: "Server error",
      error: error.message
    });
  }
};


exports.getEntity = async function (req, res) {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const { fromDate, toDate, entity_name } = req.query;
    const { amenities, spacetypes, status, activity_status, audit_status, opening_time, closing_time, search } = req.body;
    const { role, user_id } = req.user;

    const query = {};

    if (role === "referral_partner") query.referredBy = user_id;
    else if (role === "entity_manager") query.owner = user_id;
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
          $all: amenities.map(id => ({
            $elemMatch: {
              amenity: new mongoose.Types.ObjectId(id),
              status: 'Pending'
            }
          }))
        };
      }

      if (spacetypes?.length > 0) {
        query.spacetypes = {
          $exists: true,
          $not: { $size: 0 },
          $all: spacetypes.map(id => ({
            $elemMatch: {
              spacetype: new mongoose.Types.ObjectId(id),
              status: 'Pending'
            }
          }))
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

    res.status(200).json({
      success: true,
      msg: "Entities fetched successfully",
      data: entities,
      totalDocuments,
      totalPages,
      currentPage: parseInt(page),
      bookingsPerPage: parseInt(limit)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, msg: "Server error", error: error.message });
  }
};

exports.getEntityById = async function (req, res) {
  try {
    const entityId = req.params.id || req.user.entity_id;
    const entity = await Entity.findById(entityId)
      .populate("amenities.amenity", "_id title description logo")
      .populate("spacetypes.spacetype", "_id title description logo")
      .populate("bookings")
      .populate("owner");

    if (!entity) {
      return res.status(404).json({ success: false, msg: "Entity not found" });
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

    return res.status(200).json({
      success: true,
      msg: "Entity fetched",
      data: baseResponse,
    });
  } catch (error) {
    console.error("Get entity error:", error);
    return res.status(500).json({
      success: false,
      msg: "Server error",
      error: error.message,
    });
  }
};

exports.updateProfile = async function (req, res) {
  try {
    const { role, user_id, entity_id } = req.user;
    let updateData = { ...req.body };

    if (role.toLowerCase() === "professional") {
      const updatedUser = await User.findByIdAndUpdate(
        user_id,
        { $set: updateData },
        { new: true, runValidators: true }
      ).select("-password -otp -otpExpiry -refreshToken");

      if (!updatedUser) {
        return res.status(404).json({ message: "User not found." });
      }

      return res.status(200).json({
        success: true,
        msg: "Professional Profile Updated Successfully",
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

      if ("isNewUser" in updateData) {
        const entity = await Entity.findById(id).select("owner");
        if (!entity) {
          return res.status(401).json({ message: "Entity not found." });
        }
        await User.findByIdAndUpdate(entity.owner, {
          $set: { isNewUser: req.body.isNewUser },
        });
        delete updateData.isNewUser;
      }

      if (req.body.images !== undefined) {
        updateData.images = req.body.images;
      }
      if (updateData.weeklyAvailability) {
        updateData.weeklyAvailability = updateData.weeklyAvailability;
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
        return res.status(404).json({ message: "Entity not found." });
      }

      const entityObj = updatedProfile.toObject();
      delete entityObj.bookings;
      delete entityObj.customers;

      return res.status(200).json({
        success: true,
        msg: "Entity Updated Successfully",
        data: entityObj,
      });
    }
    else {
      return res.status(403).json({
        success: false,
        msg: "Your role is not allowed to update profile here."
      });
    }
  } catch (error) {
    console.error("Update profile error:", error);
    return res.status(500).json({
      success: false,
      msg: "Server Error",
      error: error.message,
    });
  }
};


//Admin Amenity Managment section
exports.addAmenity = async (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "File size exceeds 5MB limit",
        });
      }

      if (uploadError.message.includes("Invalid file format")) {
        return res.status(400).json({
          success: false,
          message: uploadError.message,
        });
      }

      return res.status(400).json({
        success: false,
        message: "File upload error: " + uploadError.message,
      });
    }

    try {
      const { entityId, amenityId } = req.body;
      const file = req.file;

      if (!entityId) {
        return res.status(400).json({
          success: false,
          message: "Entity ID is required",
        });
      }

      if (!amenityId) {
        return res.status(400).json({
          success: false,
          message: "Amenity ID is required",
        });
      }

      if (!file) {
        return res.status(400).json({
          success: false,
          message: "No file uploaded",
        });
      }

      // Find entity
      const entity = await Entity.findById(entityId);
      if (!entity) {
        return res.status(404).json({
          success: false,
          message: "Entity not found with the provided ID",
        });
      }

      // Validate amenity master data
      const existingAmenity = await Amenity.findById(amenityId);
      if (!existingAmenity) {
        return res.status(404).json({
          success: false,
          message: "Amenity not found with the provided ID",
        });
      }

      // Validate file format
      const allowedFormats = ["jpeg", "jpg", "png"];
      const fileFormat = file.originalname.split(".").pop().toLowerCase();
      if (!allowedFormats.includes(fileFormat)) {
        return res.status(400).json({
          success: false,
          message: "Invalid file format. Only jpeg, jpg, and png are allowed",
        });
      }

      const fileUrl = await uploadFileToS3(file);

      let isVerified = false;
      let verificationDetails = "";

      const BEDROCK_VISION_MODEL_ID = process.env.BEDROCK_VISION_MODEL_ID;
      if (!BEDROCK_VISION_MODEL_ID) {
        return res.status(500).json({
          success: false,
          message: "Bedrock configuration error - Model ID not configured",
        });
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

      return res.status(200).json({
        success: true,
        message: "Amenity added to entity successfully",
        entity: responseEntity,
      });
    } catch (err) {
      console.error("Error in addAmenity controller:", err);
      return res.status(500).json({
        success: false,
        message: "Server Error",
        error: err.message,
      });
    }
  });
};


exports.getAmenity = async (req, res) => {
  try {
    const response = await Amenity.find({});
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.getAmenityById = async (req, res) => {
  try {
    const id = req.params.id;
    const response = await Amenity.findById({ _id: id });
    if (!response) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Amenity not found",
      });
    }
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.deleteAmenity = async (req, res) => {
  try {
    const { id } = req.params;
    await Amenity.findByIdAndDelete(id);
    res.status(200).json({
      success: true,
      message: 'Amenity deleted successfully',
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};

exports.editAmenity = async (req, res) => {
  try {
    const { id } = req.params;
    const { imageUrl, amenityTitle } = req.body;
    const response = await Amenity.findByIdAndUpdate(
      { _id: id },
      { imageUrl, amenityTitle },
    );
    res.status(200).json({
      success: true,
      data: response,
      message: 'Amenity updated successfully',
    });
  }
  catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};


// User Entity Menu management section
exports.addMenuItem = async (req, res) => {
  try {
    const { itemTitle, price } = req.body;
    const file = req.files.file;
    if (!file) {
      return res.status(400).json({
        success: false,
        message: "No file uploaded"
      });
    }
    const formattypes = ["jpeg", "jpg", "png"];
    const fileformat = file.name.split(".")[1].toLowerCase();
    if (!formattypes.includes(fileformat)) {
      return res.status(400).json({
        success: false,
        message: "Invalid file format. Only jpeg, jpg, and png are allowed"
      });
    }
    const response = await cloudinaryFileUpload(file, "uploadFolder");
    let menu = await Menu.create({ imageUrl: response.secure_url, itemTitle, price });
    res.status(200).json({
      success: true,
      message: 'Menu item added successfully',
      data: menu
    });
  }
  catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server Error"
    });
  }
};

exports.getMenuItem = async (req, res) => {
  try {
    const response = await Menu.find({});
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.getMenuItemById = async (req, res) => {
  try {
    const id = req.params.id;
    const response = await Menu.findById({ _id: id });
    if (!response) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Item not found",
      });
    }
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.deleteMenuItem = async (req, res) => {
  try {
    const { id } = req.params;
    await Menu.findByIdAndDelete(id);
    res.status(200).json({
      success: true,
      message: 'Item deleted successfully',
    });
  }
  catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};

exports.editMenuItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { imageUrl, itemTitle, price } = req.body;
    const response = await Menu.findByIdAndUpdate(
      { _id: id },
      { imageUrl, itemTitle, price },
    );
    res.status(200).json({
      success: true,
      data: response,
      message: 'Item updated successfully',
    });
  }
  catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};


//User Space management section

exports.addSpace = async (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "File size exceeds 5MB limit",
        });
      }
      return res.status(400).json({
        success: false,
        message: "File upload error: " + uploadError.message,
      });
    }
    try {
      const { spaceTypeId } = req.body;
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: "No file uploaded",
        });
      }

      if (!spaceTypeId) {
        return res.status(400).json({
          success: false,
          message: "SpaceType ID is required",
        });
      }

      const existingSpace = await Space.findById(spaceTypeId);
      if (!existingSpace) {
        return res.status(404).json({
          success: false,
          message: "Space type not found with the provided ID",
        });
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

      const updatedSpace = await Space.findByIdAndUpdate(
        spaceTypeId,
        { imageUrl: fileUrl, isVerified, verificationDetails },
        { new: true }
      );

      res.status(200).json({
        success: true,
        message: "Space type image updated successfully",
        fileUrl: fileUrl,
        isVerified: isVerified,
        verificationDetails: verificationDetails,
        data: updatedSpace,
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({
        success: false,
        message: "Server Error",
      });
    }
  });
};

exports.getSpace = async (req, res) => {
  try {
    const response = await Space.find({});
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.getSpaceById = async (req, res) => {
  try {
    const id = req.params.id;
    const response = await Space.findById({ _id: id });
    if (!response) {
      return res.status(404).json({
        success: false,
        data: null,
        message: "Space not found",
      });
    }
    res.status(200).json({
      success: true,
      data: response,
    });
  }
  catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

exports.deleteSpace = async (req, res) => {
  try {
    const { id } = req.params;
    await Space.findByIdAndDelete(id);
    res.status(200).json({
      success: true,
      message: 'Space deleted successfully',
    });
  }
  catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};
exports.editSpace = async (req, res) => {
  try {
    const { id } = req.params;
    const { imageUrl, spaceTitle } = req.body;
    const response = await Space.findByIdAndUpdate(
      { _id: id },
      { imageUrl, spaceTitle },
    );
    res.status(200).json({
      success: true,
      data: response,
      message: 'Space updated successfully',
    });
  }
  catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: 'Server Error',
    });
  }
};


// Update Entity Timings
exports.updateEntityTiming = async (req, res) => {
  try {
    const userId = req.user._id; // Assuming user is authenticated and user ID is available in req.user
    const { opening_time, closing_time, status } = req.body;
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { opening_time, closing_time, status },
      { new: true }
    );
    res.status(200).json({
      success: true,
      message: 'Entity timings updated successfully',
      data: updatedUser
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
};