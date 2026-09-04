const mongoose = require('mongoose');

const tableSchema = new mongoose.Schema(
  {
    table_no: {
      type: String,
      required: true,
      match: /^[a-zA-Z0-9]*$/,
    },
    occupancy: {
      type: Number,
      required: true,
    },
    isAvailable: {
      type: Boolean,
    },
    spaceType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MasterData',
      required: false,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    price: {
      type: Number,
      default: 0,
    },
    entity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },
  },
  { timestamps: true },
);

// Compound index for efficient table lookups per entity
tableSchema.index({ entity: 1, isAvailable: 1 });

const Table = mongoose.model('Table', tableSchema);
module.exports = Table;
