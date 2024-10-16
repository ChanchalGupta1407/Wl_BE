const mongoose = require("mongoose");


const tableSchema = new mongoose.Schema({
    table_no: {
        type: Number,
        required: true
    },
    occupancy: {
        type: Number,
        enum: [2, 4, 8],
        default: 2,
        required: true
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