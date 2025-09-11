// controllers/restaurantController.js
const Menu = require('../models/Menu');
const Amenity = require('../models/Amenities');
const Space = require('../models/space-types');
const User = require('../models/user');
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
      name, email, address, contact_no,
      opening_time, closing_time, status,
      amenities, spacetypes, tables, bookings,
      customers, images, referredBy, keyHighlight,
      mockReview, currentStatus,
      location
    } = req.body;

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

    if (role === "professional") {
      query.activity_status = 'Deactive';
      query.audit_status = 'Pending';

      if (amenities?.length > 0) {
        query.amenities = {
          $exists: true,
          $not: { $size: 0 },
          $all: amenities.map(id => ({
            $elemMatch: { 
              amenity_id: new mongoose.Types.ObjectId(id),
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
              space_id: new mongoose.Types.ObjectId(id),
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
      .populate('amenities.amenity_id')
      .populate('spacetypes.space_id')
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
          .filter(a => a.status === 'Pending' && (!amenities || amenities.includes(a.amenity_id?._id.toString())))
          .map(a => ({
            _id: a.amenity_id?._id,
            title: a.amenity_id?.title,
            description: a.amenity_id?.description,
            logo: a.amenity_id?.logo,
            status: a.status
          })),
        spacetypes: entity.spacetypes
          .filter(s => s.status === 'Pending' && (!spacetypes || spacetypes.includes(s.space_id?._id.toString())))
          .map(s => ({
            _id: s.space_id?._id,
            title: s.space_id?.title,
            description: s.space_id?.description,
            logo: s.space_id?.logo,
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
      msg: "Entities fetched successfully for professional",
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
        const entity_id = req.params.id || req.user.entity_id; 
        const entity = await Entity.findById(entity_id)
            .populate("amenities.amenity_id", "_id title description logo")
            .populate("spacetypes.space_id", "_id title description logo")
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

        // Handle isNewUser update for User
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

        if (req.body.images !== undefined) {
            updateData.images = req.body.images;
        }
        if (req.body.keyHighlights !== undefined) {
            updateData.keyHighlights = req.body.keyHighlights;
        }
        let updatedEntity;
        
        if (Object.keys(updateData).length > 0) {
            updatedEntity = await Entity.findByIdAndUpdate(
                id,
                { $set: updateData },
                { new: true, runValidators: true }
            ).populate('owner')
             .populate('amenities')
             .populate('spacetypes')
             .populate('tables')
             .populate('keyHighlights');
            
            if (!updatedEntity) {
                return res.status(404).json({ message: "Entity not found." });
            }
        } else {

            updatedEntity = await Entity.findById(id)
                .populate('owner')
                .populate('amenities')
                .populate('spacetypes')
                .populate('tables')
                .populate('keyHighlights');
        }

        if (!updatedEntity) {
            return res.status(404).json({ message: "Entity not found." });
        }

        const entityObj = updatedEntity.toObject();
        delete entityObj.bookings;
        delete entityObj.customers;

        return res.status(200).json({
            success: true,
            msg: "Entity Updated Successfully",
            data: entityObj
        });

    } catch (error) {
        console.error("Update entity error:", error);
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
