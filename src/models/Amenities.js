const mongoose = require("mongoose");

const amenitySchema = new mongoose.Schema({
  title: { 
    type: String, 
    required: true 
  },
  description: { 
    type: String, 
    required: true 
  },
  logo: { 
    type: String ,
    default : ""
  },
  // status: {
  //   type: String,
  //   enum: ["APPROVED", "PENDING", "REJECTED"],
  //   default: "PENDING",
  // },
});

const Amenity = mongoose.model("Amenity", amenitySchema);
module.exports = Amenity;
