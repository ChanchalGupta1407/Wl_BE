// controllers/restaurantController.js
const Menu = require('../models/Menu');
const Amenity = require('../models/Amenities');
const Space = require('../models/space-types');
const User = require('../models/user')
const Entity = require("../models/entity");
const mongoose = require("mongoose");
const { uploadFileToS3 } = require("../utils/s3Uploader"); 
const multer = require("multer");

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

// Admin Entity Management
exports.addEntity = async function (req, res) {
    try {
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
            currentStatus
        } = req.body;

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
            keyHighlight: keyHighlight || [], // Array of key highlights
            mockReview: mockReview || {
                rating: 0,
                totalReviews: 0,
                reviews: []
            },
            currentStatus: currentStatus || "Closed" // Open/Closed status
        });
            
        if (!name || !email) {
            return res.status(400).json({
                success: false,
                msg: "All required fields (name, email) must be provided.",
            });
        }
        
        if (role === "referral_partner") {
            newEntity.referredBy = user_id;
        } else if (role === "entity_manager") {
            newEntity.owner = user_id;
        } else {
            return res.status(403).json({
                success: false,
                msg: "Unauthorized access. Role not supported.",
            });
        }

        await newEntity.save();

        const roleSpecificMessage =
            role === "referral_partner"
                ? "Entity registered successfully by referral partner."
                : "Entity added successfully by entity manager.";

        res.status(201).json({
            success: true,
            msg: roleSpecificMessage,
            data: {
                entity_id: newEntity._id,
                name: newEntity.name,
                email: newEntity.email,
                address: newEntity.address,
                opening_time: newEntity.opening_time,
                closing_time: newEntity.closing_time,
                status: newEntity.status,
                activity_status: newEntity.activity_status || "Deactive",
                audit_status: newEntity.audit_status || "Pending",
                amenities: newEntity.amenities,
                spacetypes: newEntity.spacetypes,
                images: newEntity.images,
                referredBy: newEntity.referredBy,
                keyHighlight: newEntity.keyHighlight,
                mockReview: newEntity.mockReview,
                currentStatus: newEntity.currentStatus
            },
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: 'Server Error',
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

    // Role-based filtering
    if (role === "referral_partner") {
      query.referredBy = user_id; 
    } else if (role === "entity_manager") {
      query.owner = user_id; 
    }

    // Date filtering
    if (fromDate && toDate) query.createdAt = { $gte: new Date(fromDate), $lte: new Date(toDate) };
    else if (fromDate) query.createdAt = { $gte: new Date(fromDate) };
    else if (toDate) query.createdAt = { $lte: new Date(toDate) };

    // Name search
    if (entity_name) query.name = { $regex: entity_name, $options: "i" };

    // Professional role filters
    if (role === "professional") {
      query.activity_status = 'Active';
      query.audit_status = 'Approved';

      // Apply amenities filter only if provided
      if (amenities?.length > 0) {
        query.amenities = {
          $elemMatch: {
            amenity_id: { $in: amenities.map(id => new mongoose.Types.ObjectId(id)) }
          }
        };
      }

      // Apply spacetypes filter only if provided
      if (spacetypes?.length > 0) {
        query.spacetypes = {
          $elemMatch: {
            space_id: { $in: spacetypes.map(id => new mongoose.Types.ObjectId(id)) }
          }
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

    const totalDocuments = await Entity.countDocuments(query);
    const totalPages = Math.ceil(totalDocuments / limit);

    const entities = await Entity.find(query)
      .populate("amenities.amenity_id", "_id title description logo")
      .populate("spacetypes.space_id", "_id title description logo")
      .populate("tables")
      .populate("bookings")
      .populate("submitted_at", "createdAt")
      .skip(skip)
      .limit(limit);

    const formattedEntities = entities.map(entity => {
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
        amenities: entity.amenities
          .filter(a => a.status === 'Approved')
          .map(a => ({
            _id: a.amenity_id?._id,
            title: a.amenity_id?.title,
            description: a.amenity_id?.description,
            logo: a.amenity_id?.logo,
            status: a.status
          })),
        spacetypes: entity.spacetypes
          .filter(s => s.status === 'Approved')
          .map(s => ({
            _id: s.space_id?._id,
            title: s.space_id?.title,
            description: s.space_id?.description,
            logo: s.space_id?.logo,
            status: s.status
          })),
        Submitted_at: entity.submitted_at?.createdAt || null,
        referredBy: entity.referredBy,
        referredOn: entity.createdAt
      };

      if (role === "referral_partner" || role === "professional") {
        return { ...baseResponse, activity_status: entity.activity_status, audit_status: entity.audit_status };
      }

      return baseResponse;
    });

    res.status(200).json({
      success: true,
      msg: `Entities fetched successfully for ${role}`,
      data: formattedEntities,
      totalDocuments,
      totalPages,
      currentPage: page,
      bookingsPerPage: limit
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      msg: "Server Side Error",
      error: error.message
    });
  }
};





exports.getEntityById = async function (req, res) {
    try {
        const entity_id = req.params.id || req.user.entity_id; 
        const entity = await Entity.findById(entity_id)
            .populate("amenities.amenity_id", "_id title description logo")
            .populate("spacetypes.space_id", "_id title description logo")
            .populate("tables")
            .populate("bookings")
            .populate("owner");

        if (!entity) {
            return res.status(404).json({ success: false, msg: "Entity not found" });
        }
        const getCurrentStatus = (opening_time, closing_time) => {
            const now = new Date();
            const currentTime = now.getHours() * 60 + now.getMinutes();
            const [openHour, openMin] = opening_time.split(':').map(Number);
            const [closeHour, closeMin] = closing_time.split(':').map(Number);
            
            const openTime = openHour * 60 + openMin;
            const closeTime = closeHour * 60 + closeMin;
            
            return currentTime >= openTime && currentTime <= closeTime ? "Open" : "Closed";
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
            amenities: entity.amenities.map(a => ({
                _id: a.amenity_id?._id,
                title: a.amenity_id?.title,
                description: a.amenity_id?.description,
                logo: a.amenity_id?.logo,
                status: a.status
            })),
            spacetypes: entity.spacetypes.map(s => ({
                _id: s.space_id?._id,
                title: s.space_id?.title,
                description: s.space_id?.description,
                logo: s.space_id?.logo,
                status: s.status
            })),
            Submitted_at: entity.submitted_at?.createdAt || null,
            referredBy: entity.referredBy,
            referredOn: entity.createdAt,
        };

        if (req.user.role === "referral_partner") {
            baseResponse.activity_status = entity.activity_status;
            baseResponse.audit_status = entity.audit_status;
        }
        if (req.user.role === "professional") {
            baseResponse.keyHighlight = entity.keyHighlight || [];
            baseResponse.currentStatus = entity.currentStatus || getCurrentStatus(entity.opening_time, entity.closing_time);
            baseResponse.mockReview = entity.mockReview || {
                rating: 0,
                totalReviews: 0,
                reviews: []
            };
            baseResponse.openingHours = `${entity.opening_time} - ${entity.closing_time}`;
        }

        res.status(200).json({
            success: true,
            msg: "Entity fetched",
            data: baseResponse,
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "server error",
            error: error.message
        });
    }
};

exports.updateEntityById = async function (req, res) {
    try {
        const id = req.params.id || req.user.entity_id; 

        let updateData = { ...req.body };

        if (req.body.hasOwnProperty('isNewUser')) {
            const entity = await Entity.findById(id);
            if (!entity) {
                return res.status(404).json({ message: "Entity not found." });
            }
            await User.findByIdAndUpdate(
                entity.owner,
                { $set: { isNewUser: req.body.isNewUser } },
                { new: true }
            );
            delete updateData.isNewUser;
        }

        if (Object.keys(updateData).length > 0) {
            await Entity.findByIdAndUpdate(
                id,
                { $set: updateData },
                { new: true, runValidators: true }
            );
        }

        const updatedEntity = await Entity.findById(id)
            .populate('owner')
            .populate('tables')
            .populate('bookings')
            .populate('customers');

        if (!updatedEntity) {
            return res.status(404).json({ message: "Entity not found." });
        }

        return res.status(200).json({
            success: true,
            msg: "Entity Updated Successfully",
            data: updatedEntity
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            msg: "Server Error",
            error: error.message
        });
    }
};

//Admin Amenity Managment section
exports.addAmenity = async (req, res) => {
  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      if (uploadError.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: "File size exceeds 5MB limit",
        });
      }
      
      if (uploadError.message.includes('Invalid file format')) {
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
      const { amenityId } = req.body;
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: "No file uploaded",
        });
      }

      if (!amenityId) {
        return res.status(400).json({
          success: false,
          message: "Amenity ID is required",
        });
      }
      const existingAmenity = await Amenity.findById(amenityId);
      if (!existingAmenity) {
        return res.status(404).json({
          success: false,
          message: "Amenity not found with the provided ID",
        });
      }
      const allowedFormats = ["jpeg", "jpg", "png"];
      const fileFormat = file.originalname.split(".").pop().toLowerCase();
      if (!allowedFormats.includes(fileFormat)) {
        return res.status(400).json({
          success: false,
          message: "Invalid file format. Only jpeg, jpg, and png are allowed",
        });
      }
      const fileUrl = await uploadFileToS3(file);
      const updatedAmenity = await Amenity.findByIdAndUpdate(
        amenityId, 
        { imageUrl: fileUrl }, 
        { new: true }
      );
      
      res.status(200).json({
        success: true,
        message: "Amenity image updated successfully",
        fileUrl: fileUrl, 
        data: updatedAmenity,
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
        console.log("error");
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
        console.log("error");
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
        console.log("error");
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
        console.log("error");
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

      const updatedSpace = await Space.findByIdAndUpdate(
        spaceTypeId,
        { imageUrl: fileUrl },
        { new: true }
      );

      res.status(200).json({
        success: true,
        message: "Space type image updated successfully",
        fileUrl: fileUrl, 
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
        console.log("error");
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
        console.log("error");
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
