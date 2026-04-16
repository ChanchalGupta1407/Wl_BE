const mongoose = require('mongoose');

const dataArchiveSchema = new mongoose.Schema(
  {
    originalId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    collectionName: {
      type: String,
      required: true,
      index: true,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    archivedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    originalCreatedAt: Date,
    originalUpdatedAt: Date,
  },
  { timestamps: true },
);

dataArchiveSchema.index({ collectionName: 1, archivedAt: 1 });

const DataArchive = mongoose.model('DataArchive', dataArchiveSchema);

module.exports = DataArchive;
