const mongoose = require('mongoose');

const restaurantSchema = new mongoose.Schema({
    name: {
        type: String, 
        required: true, 
        unique: true,
        trim: true
    },
    address: { 
        type: String, 
        required: true 
    },
    email: {
        type: String,
        trim: true,
        required: true
    },
    contact_no: {
        type: String,
        trim: true,
        required: true
    },
    date:{
        type: Date,
    },
    opening_time: {
        type: Date,
        required: true
    },
    closing_time: {
        type: Date,
        required: true
    },
    status: {
        type: String,
        enum: ['Open', 'Closed'],
        default: 'Closed',
    },
    amenities: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Amenity', 
    }],
    spacetypes: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Spacetype'
    }],
    tables: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Table',
    }]
});

restaurantSchema.methods.updateRating = function (newRating) {
    this.totalRating += newRating;
    this.feedbackCount += 1;
    this.averageRating = this.totalRating / this.feedbackCount;
    return this.save()
}

const Restaurant = mongoose.model('Restaurant', restaurantSchema);
module.exports = Restaurant;