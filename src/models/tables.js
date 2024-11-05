const { string } = require("@tensorflow/tfjs");
const mongoose = require("mongoose");


const tableSchema = new mongoose.Schema({
    table_no: {
        type: String,
        required: true,
        match: /^[a-zA-Z0-9]*$/,
    },
    occupancy: {
        type: Number,
        required: true,
    },
    available_seats: {
        type: Number,
        required: false
    },
    isAvailable:{
        type: Boolean,
    },
    restaurant: { 
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Restaurant',
        required: true 
    }
}, { timestamps: true });

const Table = mongoose.model('Table', tableSchema)
module.exports = Table;