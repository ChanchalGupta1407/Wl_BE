const mongoose = require("mongoose");

const spacetypeSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: { type: String, required: true },
    logo: { type: String}
})

const Spacetype = mongoose.model("Spacetype", spacetypeSchema);
module.exports = Spacetype;