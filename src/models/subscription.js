const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
    planName: {
        type: String,
        required: true,
        enum: ["Basic","Premium","VIP"],
    },
    price: {
        type: Number,
        required: true
    },
    duration: {
        type: Number,
        required: true
    },
    benefits: {
        type: [String],
        required: true
    },
    createdAt:{
        type: Date,
        default: Date.now,
    }

},{timestamps:true});

const Subscription = mongoose.model('Subscription', subscriptionSchema);
module.exports = Subscription;

