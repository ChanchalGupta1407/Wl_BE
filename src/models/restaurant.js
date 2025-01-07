const { string } = require("@tensorflow/tfjs");
const mongoose = require("mongoose");

const restaurantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: false,
    trim: true,
  },
  address: {
    type: String,
    required: false,
  },
  email: {
    type: String,
    trim: true,
    required: false,
  },
  contact_no: {
    type: String,
    trim: true,
    required: false,
  },
  date: {
    type: Date,
  },
  opening_time: {
    type: String,
    required: false,
  },
  closing_time: {
    type: String,
    required: false,
  },
  status: {
    type: String,
    enum: ["Open", "Closed"],
    default: "Closed",
  },
  activity_status: {
    type: String,
    enum: ['Active', 'Deactive'],
    default: 'Deactive'
  },
  audit_status: {
    type: String,
    enum: ['Pending','Approved', 'Rejected'],
    default: 'Pending'
  },
  amenities: [
    {
      amenity_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Amenity",
        required: true
      },
      status: {
        type: String,
        enum: ['Pending','Approved', 'Rejected'],
        default: 'Pending'
      }
    }
  ],
  spacetypes: [
    {
      space_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Spacetype",
        required: true
      },
      status: {
        type: String,
        required: true,
        enum: ['Pending','Approved', 'Rejected'],
        default: 'Pending'
      }
    }
  ],
  tables: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
    },
  ],
  reservations: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reservation",
    },
  ],
  customers: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
    },
  ],
  images: [
    {
      type: String,
    },
  ],
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false,  
  },
  submitted_at: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Audit'
  }
}, {timestamps:true});

restaurantSchema.methods.updateRating = function (newRating) {
  this.totalRating += newRating;
  this.feedbackCount += 1;
  this.averageRating = this.totalRating / this.feedbackCount;
  return this.save();
};

const Restaurant = mongoose.model("Restaurant", restaurantSchema);
module.exports = Restaurant;
