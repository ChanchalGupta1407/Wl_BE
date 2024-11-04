const Amenity = require("../models/Amenities");
const Restaurant = require("../models/restaurant");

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
exports.chooseAmenitiesForRestaurant = async (req, res) => {
  try {
    const { amenities } = req.body;
    const restaurantId = req.user.restaurant_id;

    if (!amenities || !Array.isArray(amenities)) {
      return res
        .status(400)
        .json({ success: true, message: "Please provide list of Amenities" });
    }

    const updatedRestaurant = await Restaurant.findByIdAndUpdate(
      restaurantId,
      { amenities },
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
      message: "Amenities uupdated successfully",
      data: updatedRestaurant,
    });
  } catch (err) {
    // console.error(err);
    res.status(500).json({
      success: false,
      message: "Error updating amenities",
      error: err.message,
    });
  }
};

// Get amenites for a Restaurant
exports.getAmenitiesByRestaurantId = async (req, res) => {
  try {
    const { restaurantId } = req.params;

    const restaurant = await Restaurant.findById(restaurantId).populate(
      "amenities"
    );

    if (!restaurant) {
      return res.status(404).json({
        msg: "Restaurant was not found",
      });
    }

    res.status(200).json({
      success: true,
      msg: "Fetched all the Amenities for this Restaurant.",
      amenities: restaurant.amenities,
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
  const { title, description, logo, status } = req.body;
  console.log(req.body);

  try {
    if (!title || !description) {
      return res.status(400).json({
        success: false,
        message: "Please provide both title and description",
      });
    }

    const newAmenity = new Amenity({
      title,
      description,
      logo,
      status,
    });

    const savedAmenity = await newAmenity.save();

    res.status(201).json({
      success: true,
      message: "Amenity added successfully",
      data: savedAmenity,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error adding amenity",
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
