const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
    planType: {
        type: String,
        required: true,
        unique: true
    },
    price: {
        type: Number,
        required: true
    },
    benefits: {
        type: [String],
        required: true
    },
    isRecommended:{
        type: Boolean,
        default: false
    }    
},{timestamps:true});

const Subscription = mongoose.model('Subscription', subscriptionSchema);
module.exports = Subscription;

