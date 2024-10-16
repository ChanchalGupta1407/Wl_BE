const Restaurant = require("../models/restaurant");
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

exports.getSpacetypesByRestaurantId = async (req, res) => {
  try {
    const { restaurantId } = req.params;

    const restaurant = await Restaurant.findById(restaurantId).populate(
      "spacetypes"
    );

    if (!restaurant) {
      return res.status(404).json({ msg: "Restaurant not found" });
    }

    res.status(200).json({
      success: true,
      msg: "Fetched all the Spacetypes for this Restaurant.",
      spacetypes: restaurant.spacetypes,
    });
  } catch (error) {
    res.status(500).json({
      succes: false,
      msg: "Server error in fetching Spacetypes",
      error: error.message,
    });
  }
};

exports.chooseSpacetypesForRestaurant = async (req, res) => {
  try {
    const { spacetypes } = req.body;
    const restaurantId = req.params.restaurantId;

    if (!spacetypes || !Array.isArray(spacetypes)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid list of spacetypes.",
      });
    }

    const updatedRestaurant = await Restaurant.findByIdAndUpdate(
      restaurantId,
      { spacetypes },
      { new: true }
    );

    if (!updatedRestaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found or update failed.",
      });
    }

    res.status(200).json({
      success: true,
      message: "Spacetypes updated successfully",
      data: updatedRestaurant,
    });
  } catch (error) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: " Server Error updating spacetypes",
      error: error.message,
    });
  }
};
