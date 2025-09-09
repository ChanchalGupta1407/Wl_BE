const mongoose = require("mongoose");

const KeyHighlightSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true, 
      trim: true,
    },
    icon: {
      type: String,
      required: true, 
      trim: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Entity",
      default: null,
    },

    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "KeyHighlight",
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("KeyHighlight", KeyHighlightSchema);
