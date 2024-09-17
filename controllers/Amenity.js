const Amenity = require("../models/Amenities");

exports.addAmenities = async (req, res) => {
    try {
        const newAmenity = new Amenity(req.body);
        await newAmenity.save();
        res.json(newAmenity);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}

exports.getAmenities = async(req, res) => {
    try {
        const amenities = await Amenity.find();
        res.status(200).json(amenities);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}

exports.getAmenity = async (req, res) => {
    try {
        const amenity = await Amenity.findById(req.params);
        res.status(200).json(amenity);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}