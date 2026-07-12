const mongoose = require('mongoose');

const shiftTemplateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    open: {
      type: String,
      required: true,
      validate: {
        validator: function (v) {
          return /^([01]\d|2[0-3]):?([0-5]\d)$/.test(v);
        },
        message: (props) => `${props.value} is not a valid time format! Use HH:MM`,
      },
    },
    close: {
      type: String,
      required: true,
      validate: {
        validator: function (v) {
          return /^([01]\d|2[0-3]):?([0-5]\d)$/.test(v);
        },
        message: (props) => `${props.value} is not a valid time format! Use HH:MM`,
      },
    },
    isGlobal: {
      type: Boolean,
      default: false,
      index: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

const ShiftTemplate = mongoose.model('ShiftTemplate', shiftTemplateSchema);

module.exports = ShiftTemplate;
