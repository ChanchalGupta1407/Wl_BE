const mongoose = require('mongoose');

const masterDataSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    trim: true,
    enum: [
      'Category',
      'Cuisine',
      'Amenity',
      'SpaceType',
      'TableType',
      'SubscriptionPlan',
      'FeedbackType',
      'Highlight',
    ], // Example types
  },
  value: {
    type: String,
    required: true,
    trim: true,
    unique: false, // Changed to false as uniqueness will be handled by compound index
  },
  description: {
    type: String,
    trim: true,
  },
  status: {
    type: String,
    enum: ['Active', 'Archived'],
    default: 'Active',
    index: true,
  },
  icon: {
    type: String,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

masterDataSchema.index({ type: 1, value: 1 }, { unique: true });

module.exports = mongoose.model('MasterData', masterDataSchema);
