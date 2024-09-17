const mongoose = require("mongoose");


const tableSchema = new mongoose.Schema({
    restaurantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Restaurant",
        required: true
    },
    tableNumber: {
        type: Number,
        required: true
    },
    tableSize: {
        type: Number,
        enum: [2, 4, 8],
        default: 2,
        required: true
    },
    totalSeats: {
        type: Number,
        required: true
    },
    availableSeats: {
        type: Number,
        required: true
    },
    reservationsId : {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Reservation",
        required: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
    },
    status: {
        type: String,
        enum: ["AVAILABLE", "NOT AVAILABLE"],
        default: "NOT AVAILABLE",
    },
    totalCustomerVisited: {
        type: Number,
        default: 0
    }
}, { timestamps: true });

const Table = mongoose.model('Table', tableSchema)
module.exports = Table;