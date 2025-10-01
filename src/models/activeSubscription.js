const mongoose = require('mongoose');

/**
 * Tracks the active subscription for a specific subscriber.
 * This links a Plan to a User, Entity, or Organisation.
 */
const activeSubscriptionSchema = new mongoose.Schema({
    plan: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Plan',
        required: true,
    },
    // The entity that is subscribed
    subscriber: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        // This will refer to one of the models below based on subscriberType
        refPath: 'subscriberType',
    },
    subscriberType: {
        type: String,
        required: true,
        enum: ['User', 'Entity', 'Organisation'],
    },
    // Subscription status
    status: {
        type: String,
        required: true,
        enum: ['active', 'past_due', 'cancelled', 'pending_payment'],
        default: 'pending_payment',
        index: true,
    },
    // Dates for the current billing cycle
    startDate: {
        type: Date,
    },
    endDate: {
        type: Date,
    },
    nextBillingDate: {
        type: Date,
    },
    // ID from the payment gateway (e.g., Razorpay) for managing recurring payments
    paymentGatewaySubscriptionId: {
        type: String,
        trim: true,
        index: true,
    },
    // Record of the last payment made
    lastPayment: {
        paymentId: String,
        amount: Number,
        date: Date,
    },
    // Trial period information, if applicable
    trialEndDate: {
        type: Date,
    },
}, { timestamps: true });

const ActiveSubscription = mongoose.model('ActiveSubscription', activeSubscriptionSchema);
module.exports = ActiveSubscription;
