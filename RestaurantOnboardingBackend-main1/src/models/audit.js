const mongoose = require("mongoose");

const auditSchema = new mongoose.Schema({
  restaurant_id: {
    // type: mongoose.Schema.Types.ObjectId,
    // ref: "Restaurant",
    // Remove modify it whenever the create restaurant API is ready
    type:String,
    unique: true,
    required: true
  },
  verifiedAmenities: [{
    name: {
      type: String,
      required: true
    },
    id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    image_url: {
      type: String,
      required: true
    },
    identified_object: {
      type: [String],
      default: []
    },
    description: {
      type: String,
      required: true
    },
    clarity: {
      type: Number,
      required: true
    },
    status: {
      type: String,
      enum: ['APPROVED', 'REJECTED'],
      required: true
    }
  }],
  verifiedSpaceType: [{
    name: {
      type: String,
      required: true
    },
    id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    image_url: {
      type: String,
      required: true
    },
    identified_object: {
      type: [String],
      default: []
    },
    description: {
      type: String,
      required: true
    },
    clarity: {
      type: Number,
      required: true
    },
    status: {
      type: String,
      enum: ['APPROVED', 'REJECTED'],
      required: true
    }
  }],
  gst_verification: [{
    gst_no: {
      type: String,
      required: true,
      unique: true,
    },
    gstVerificationStatus: {
      type: String,
      required: true
    },
    statusReason: {
      type: String,
      required: true
    },
    pdf_url: {
      type: String,
      required: true
    },
  }]
});

const Audit = mongoose.model("Audit", auditSchema);
module.exports = Audit;