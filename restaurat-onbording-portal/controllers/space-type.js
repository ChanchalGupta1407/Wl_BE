const Spacetype = require("../models/space-types")

exports.addSpacetype = async(req, res) => {
    try {
        const newSpacetype = new Spacetype(req.body);
        await newSpacetype.save();
        res.json(newSpacetype);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}

exports.getSpacetypes = async(req, res) => {
    try {
        const spacetypes = await Spacetype.find();
        res.status(200).json(spacetypes);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}

exports.getSpacetype = async (req, res) => {
    try {
        const spacetype = await Spacetype.findById(req.params);
        res.status(200).json(spacetype);
    } catch (error) {
        res.status(400).json({ error: err.message });
    }
}