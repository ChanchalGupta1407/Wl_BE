const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
    planId: {
        type: String,
        required: true,
        unique: true,
    },
    name: {
        type: String,
        required: true,
    },
    price: {
        type: Number,
        required: true
    },
    originalPrice: {
        type: Number,
    },
    period: {
        type: String,
        enum: ['Daily', 'Weekly', 'Monthly', 'Annually'],
        default: 'Monthly',
    },
    desc: {
        type: String,
    },
    recommended: {
        type: Boolean,
        default: false,
    },
    popular: {
        type: Boolean,
        default: false,
    },
    color: {
        type: String,
    },
    savings: {
        type: String,
    },
    badge: {
        type: String,
    },
    features: {
        type: [String],
        required: true
    },
},{timestamps:true});

const Subscription = mongoose.model('Subscription', subscriptionSchema);
module.exports = Subscription;

