const mongoose = require("mongoose");

const auditSchema = new mongoose.Schema(
  {
    restaurant_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
    },
    restaurant_name: {
      type: String,
      required: true,
    },
    actions: {
      type: String,
      enum: ["ONBOARD", "ACTIVATE", "DEACTIVATE", "MODIFY"],
      required: true,
    },
    amenities: [
      {
        amenity: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
          ref: "Amenity",
        },
        verification_image_url: {
          type: String,
          required: true,
        },
      },
    ],
    space_types: [
      {
        space_type_: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
          ref: "Space Type",
        },
        verification_image_url: {
          type: String,
          required: true,
        },
      },
    ],
    gst_no: [
      {
        gst_no: {
          type: String,
          required: true,
          unique: true,
        },
        verification_image_url: {
          type: String,
          required: true,
        },
      },
    ],
    address: [
      {
        address: {
          type: String,
          required: true,
        },
        verification_image_url: {
          type: String,
          required: true,
        },
      },
    ],
  },
  { timestamps: true }
);

const Audit = mongoose.model("Audit", auditSchema);
module.exports = Audit;
