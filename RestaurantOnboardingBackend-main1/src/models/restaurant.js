const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true },
    address: { type: String, required: true },
    // amenities: {
    //     type: mongoose.Schema.Types.ObjectId,
    //     ref: 'Amenity'
    // },
    opening_time: { type: String, required: true },
    closing_time: { type: String, required: true },
    status: {
        type: String,
        enum: ['Open', 'Closed'],
        default: 'Closed',
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User', // Reference to the User model
        required: true,
    },
    
    // totalTables: {
    //     type: Number,
    //     required: true
    // },
    // feedbackCount: {
    //     type: Number,
    //     default: 0
    // },
    // totalRating: {
    //     type: Number,
    //     default: 0
    // },
    // averageRating: {
    //     type: Number,
    //     default: 0
    // },
    // feedback: [{
    //     type: mongoose.Schema.Types.ObjectId,
    //     ref: 'Feedback'
    // }],
    // createdAt: {
    //     type: Date,
    //     default: Date.now
    // }
});

restaurantSchema.methods.updateRating = function (newRating) {
    this.totalRating += newRating;
    this.feedbackCount += 1;
    this.averageRating = this.totalRating / this.feedbackCount;
    return this.save()
}

const Restaurant = mongoose.model('Restaurant', restaurantSchema);
module.exports = Restaurant;