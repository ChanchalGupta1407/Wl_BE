const mongoose = require("mongoose");
const Entity = require("../models/entity");
const Spacetype = require("../models/space-types");

exports.addSpacetype = async (req, res) => {
  try {
    const { title, description, logo, status } = req.body;
    if (!title || !description) {
      return res.status(400).json({
        susscess: failed,
        message: "Title and description are required.",
      });
    }
    const newSpacetype = new Spacetype({
      title,
      description,
      logo,
      status,
    });
    const savedSpaceTypes = await newSpacetype.save();
    res.status(201).json({
      status: true,
      message: "Space type added successfully.",
      data: savedSpaceTypes,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Error ading SpaceType",
      error: error.message,
    });
  }
};

exports.getSpacetypes = async (req, res) => {
  try {
    const spacetypes = await Spacetype.find();
    if (spacetypes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No space type found",
      });
    }
    res.status(200).json({
      success: true,
      message: "successfully fetched all the spacetypes",
      data: spacetypes,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Error finding Spacetypes.",
      error: error.message,
    });
  }
};

exports.updateSpacetype = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, logo, status } = req.body;
    const updatedSpacetype = await Spacetype.findByIdAndUpdate(
      id,
      { title, description, logo, status },
      { new: true }
    ).select("-__v");
    if (!updatedSpacetype) {
      return res.status(404).json({
        success: false,
        message: "Space Type not found.",
      });
    }
    res.status(200).json({
      success: true,
      message: "Space Type successfully updated.",
      data: updatedSpacetype,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      messgae: "Error Updating Space Type.",
      error: error.message,
    });
  }
};

exports.deleteSpacetype = async (req, res) => {
  try {
    const { id } = req.params;
    const deletedSpaceType = await Spacetype.findByIdAndDelete(id);
    if (!deletedSpaceType) {
      return res.status(404).json({
        success: false,
        message: "Space type not found.",
      });
    }
    res.status(200).json({
      success: true,
      message: "Space type deleted successfully.",
      data: deletedSpaceType,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting space type.",
      error: error.message,
    });
  }
};

exports.getSpacetypesByEntityId = async (req, res) => {
  try {
    const { entityId } = req.params;
    const entity = await Entity.findById(entityId).populate(
    "spacetypes.spacetype"
    );
    if (!entity) {
      return res.status(404).json({ msg: "Entity not found" });
    }
    res.status(200).json({
      success: true,
      msg: "Fetched all the Spacetypes for this Entity.",
      spacetypes: entity.spacetypes,
    });
  } catch (error) {
    res.status(500).json({
      succes: false,
      msg: "Server error in fetching Spacetypes",
      error: error.message,
    });
  }
};


exports.chooseSpacetypesForEntity = async (req, res) => {
  try {
    const { spacetypes } = req.body;
    const entityId = req.user.entity_id;

    if (!spacetypes || !Array.isArray(spacetypes)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid list of spacetypes.",
      });
    }

    const spacetypesData = spacetypes.map(id => ({
      spacetype: new mongoose.Types.ObjectId(id),
      status: 'Pending' 
    }));

    const updatedEntity = await Entity.findByIdAndUpdate(
      entityId,
      { spacetypes: spacetypesData },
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
      message: "Spacetypes updated successfully",
      data: updatedEntity,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Server Error updating spacetypes",
      error: error.message,
    });
  }
};

// Admin can will approve and reject spacetype for an entity
exports.updateEntitySpaceTypeStatus = async (req, res) => {
  const { entityId, spacetypeId } = req.params;
  const { status } = req.body; 

  if (!['Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: "Status must be either 'Approved' or 'Rejected'"
    });
  }

  try {
    const updatedEntity = await Entity.findOneAndUpdate(
      { _id: entityId, "spacetypes.spacetype": spacetypeId },
      { $set: { "spacetypes.$.status": status } },
      { new: true }
    ).populate("spacetypes.spacetype");

    if (!updatedEntity) {
      return res.status(404).json({
        success: false,
        message: "Entity or spacetype not found"
      });
    }

    res.status(200).json({
      success: true,
      message: `Spacetype status updated to ${status}`,
      data: updatedEntity
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error updating spacetype status",
      error: err.message
    });
  }
};