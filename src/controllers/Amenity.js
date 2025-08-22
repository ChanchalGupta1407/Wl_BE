const mongoose = require("mongoose");
const Amenity = require("../models/Amenities");
const Entity = require("../models/entity");
const { uploadFileToS3 } = require("../utils/s3Uploader");

// Restaurant

// Get all amenities
exports.getAllAmenities = async (req, res) => {
  try {
    const amenities = await Amenity.find({});
    res.status(200).json({
      success: true,
      message: "Fetched all the amenities",
      data: amenities,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server Error, error fetching amenities",
      error: error.message,
    });
  }
};

// Select amenities
exports.chooseAmenitiesForEntity = async (req, res) => {
  try {
    const { amenities } = req.body; // array of amenity IDs
    const entityId = req.user.entity_id;

    if (!amenities || !Array.isArray(amenities)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid list of amenities.",
      });
    }


    const amenitiesWithStatus = amenities.map(id => ({
      amenity_id: new mongoose.Types.ObjectId(id),
      status: "Pending" 
    }));

    const updatedEntity = await Entity.findByIdAndUpdate(
      entityId,
      { amenities: amenitiesWithStatus },
      { new: true }
    );

    if (!updatedEntity) {
      return res.status(404).json({
        success: false,
        message: "Entity not found or update failed.",
      });
    }

    res.status(200).json({
      success: true,
      message: "Amenities chosen successfully. Awaiting admin approval.",
      data: updatedEntity,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error updating amenities",
      error: err.message,
    });
  }
};

// Get amenites for a Restaurant
exports.getAmenitiesByEntityId = async (req, res) => {
  try {
    const { entityId } = req.params;

    const entity = await Entity.findById(entityId).populate(
      "amenities.amenity_id"
    );

    if (!entity) {
      return res.status(404).json({
        msg: "Entity was not found",
      });
    }

    res.status(200).json({
      success: true,
      msg: "Fetched all the Amenities for this Entity.",
      amenities: entity.amenities,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      msg: "Server Error in amenity",
      error: error.message,
    });
  }
};

// ADMIN

// add amenities
exports.addAmenity = async (req, res) => {
  try {
    const { amenityId } = req.body;
    const file = req.file;

    if (!amenityId) {
      return res.status(400).json({
        success: false,
        message: "Please select an amenity",
      });
    }


    if (!file) {
      return res.status(400).json({
        success: false,
        message: "Please upload an image or document",
      });
    }
    const allowedFormats = ["jpeg", "jpg", "png"];
    const fileFormat = file.originalname.split(".").pop().toLowerCase();
    if (!allowedFormats.includes(fileFormat)) {
      return res.status(400).json({
        success: false,
        message: "Invalid file format. Only jpeg, jpg, png,",
      });
    }

    if (file.size > 1 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: "File size exceeds 10MB limit",
      });
    }

    const fileUrl = await uploadFileToS3(file);
    const updatedAmenity = await Amenity.findByIdAndUpdate(
      amenityId,
      { logo: fileUrl }, 
      { new: true }
    );

    if (!updatedAmenity) {
      return res.status(404).json({
        success: false,
        message: "Amenity not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Amenity image uploaded successfully",
      data: updatedAmenity,
      fileUrl: fileUrl,
      fileName: file.originalname,
      fileType: file.mimetype,
      fileSize: file.size,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Server error during file upload",
      error: err.message,
    });
  }
};


// update amenities
exports.updateAmenityById = async (req, res) => {
  const { amenityId } = req.params;
  const { title, description, logo, status } = req.body;

  try {
    const updatedAmenity = await Amenity.findByIdAndUpdate(
      amenityId,
      { title, description, logo, status },
      { new: true }
    );

    if (!updatedAmenity) {
      return res.status(404).json({
        success: false,
        message: "Amenity not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Amenity updated successfully!",
      data: updatedAmenity,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error updating amenity",
      error: err.message,
    });
  }
};

// delete amenities
exports.deleteAmenityById = async (req, res) => {
  const { amenityId } = req.params;

  try {
    const deletedAmenity = await Amenity.findByIdAndDelete(amenityId);

    if (!deletedAmenity) {
      return res.status(404).json({
        success: false,
        message: "Amenity not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Amenity deleted successfully!",
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error deleting amenity",
      error: err.message,
    });
  }
};

// Admin will update the status of an amenity chosen by an entity
exports.updateEntityAmenityStatus = async (req, res) => {
  const { entityId, amenityId } = req.params;
  const { status } = req.body; // 'Approved' or 'Rejected'

  if (!['Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: "Status must be either 'Approved' or 'Rejected'"
    });
  }

  try {
    const updatedEntity = await Entity.findOneAndUpdate(
      { _id: entityId, "amenities.amenity_id": amenityId },
      { $set: { "amenities.$.status": status } },
      { new: true }
    ).populate("amenities.amenity_id");

    if (!updatedEntity) {
      return res.status(404).json({
        success: false,
        message: "Entity or amenity not found"
      });
    }

    res.status(200).json({
      success: true,
      message: `Amenity status updated to ${status}`,
      data: updatedEntity
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error updating amenity status",
      error: err.message
    });
  }
};

