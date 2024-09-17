const mongoose = require("mongoose");

const amenitySchema = new mongoose.Schema({
    name: { type: String, required: true },
    description: { type: String, required: true },
    logo: {type: String}
});

const Amenity = mongoose.model('Amenity', amenitySchema);
module.exports = Amenity;