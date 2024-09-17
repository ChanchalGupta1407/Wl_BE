const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
    },
    address: {
        type: String,
        required: true
    },
    totalTables: {
        type: Number,
        required: true
    },
    availableTables: {
        type: Number,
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
    feedbackCount: {
        type: Number,
        default: 0
    },
    totalRating: {
        type: Number,
        default: 0
    },
    averageRating: {
        type: Number,
        default: 0
    },
    feedback: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Feedback'
    }],
    createdAt: {
        type: Date,
        default: Date.now
    }
});

restaurantSchema.methods.updateRating = function (newRating) {
    this.totalRating += newRating;
    this.feedbackCount += 1;
    this.averageRating = this.totalRating / this.feedbackCount;
    return this.save()
}

const Restaurant = mongoose.model('Restaurant', restaurantSchema);
module.exports = Restaurant;