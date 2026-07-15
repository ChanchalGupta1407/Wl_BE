const mongoose = require('mongoose');

const ruleSchema = new mongoose.Schema(
  {
    matchType: {
      type: String,
      enum: ['starts_with', 'exact', 'contains', 'regex'],
      required: true,
    },
    value: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const performanceConfigSchema = new mongoose.Schema({
  rules: {
    type: [ruleSchema],
    default: [
      { matchType: 'starts_with', value: '/admin' },
      { matchType: 'starts_with', value: '/auth' },
      { matchType: 'exact', value: '/404' },
    ],
  },
  excludedPaths: {
    type: [String],
    default: [],
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

performanceConfigSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('PerformanceConfig', performanceConfigSchema);
