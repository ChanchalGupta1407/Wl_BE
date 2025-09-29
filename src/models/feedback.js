const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    entityId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Entity',
        required: true
    },
    bookingId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Booking',
        required: true,
        index: true
    },
    feedbackText: {
        type: String,
        required: true,
        trim: true
    },
    isAnonymous: {
        type: Boolean,
        default: false
    },
        ratings: {
            workspaceExperience: {
                type: Number,
                required: false,
                min: 1,
                max: 5
            },
            foodExperience: {
                type: Number,
                required: false,
                min: 1,
                max: 5
            },
            overallExperience: {
                type: Number,
                required: false,
                min: 1,
                max: 5
            }
        },
    replies: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Reply'
    }],
    createdAt: {
        type: Date,
        default: Date.now,
    }
}, { 
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

const Feedback = mongoose.model('Feedback', feedbackSchema);
module.exports = Feedback;