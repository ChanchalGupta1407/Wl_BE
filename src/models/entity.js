const mongoose = require("mongoose");

const entitySchema = new mongoose.Schema({
  name: { type: String, trim: true },
  address: { type: String },
  email: { type: String, trim: true },
  contact_no: { type: String, trim: true },
  date: { type: Date },

  opening_time: { type: Date },
  closing_time: { type: Date },

  status: {
    type: String,
    enum: ["Open", "Closed"],
    default: "Closed",
  },
  activity_status: {
    type: String,
    enum: ["Active", "Deactive"],
    default: "Deactive",
  },
  audit_status: {
    type: String,
    enum: ["Pending", "Approved", "Rejected"],
    default: "Pending",
  },
  allowIndividualBooking: {
    type: Boolean,
    default: false, 
  },

  amenities: [
    {
      amenity_id: { type: mongoose.Schema.Types.ObjectId, ref: "Amenity", required: true },
      status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    },
  ],
  spacetypes: [
    {
      space_id: { type: mongoose.Schema.Types.ObjectId, ref: "Spacetype", required: true },
      status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
    },
  ],

  tables: [{ type: mongoose.Schema.Types.ObjectId, ref: "Table" }],
  bookings: [{ type: mongoose.Schema.Types.ObjectId, ref: "Booking" }],
  customers: [{ type: mongoose.Schema.Types.ObjectId, ref: "Customer" }],
  images: [{ type: String }],
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

  location: {
    type: {
      type: String,
      enum: ["Point"],
      default: "Point",
    },
    coordinates: {
      type: [Number], 
      required: true,
    },
  },
 keyHighlights: [{
  // For both admin and custom highlights
  _id: { type: mongoose.Schema.Types.ObjectId },
  name: { type: String },
  label: { type: String },
  icon: { type: String, required: true },
  color: { type: String },
  
  // Common fields
  isCustom: { type: Boolean, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  entityId: { type: mongoose.Schema.Types.ObjectId, ref: "Entity" },
  createdAt: { type: Date },
  updatedAt: { type: Date }
}],
  
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  submitted_at: { type: mongoose.Schema.Types.ObjectId, ref: "Audit" },
  totalRating: { type: Number, default: 0 },
  feedbackCount: { type: Number, default: 0 },
  averageRating: { type: Number, default: 0 },
}, { timestamps: true });

entitySchema.index({ location: "2dsphere" });

entitySchema.methods.updateRating = function (newRating) {
  this.totalRating += newRating;
  this.feedbackCount += 1;
  this.averageRating = this.totalRating / this.feedbackCount;
  return this.save();
};

const Entity = mongoose.model("Entity", entitySchema);
module.exports = Entity;