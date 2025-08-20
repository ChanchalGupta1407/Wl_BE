const mongoose = require('mongoose');

const employeeSchema = new mongoose.Schema({
  name: { 
    type: String, 
    required: true,
    trim: true
  },
  email: { 
    type: String, 
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  employeeId: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  contact_no: {
    type: String,
    required: true,
    trim: true,
    unique: true,
  },
  profile_img: {
    type: String,
    default: null
  },
  designation: {
    type: String,
    required: true,
    trim: true
  },
  department: {
    type: String,
    trim: true
  },
  dob: {
    type: Date
  },
  gender: {
    type: String,
    enum: ["Male", "Female", "Other"],
    default: null
  },
  role: { 
    type: String, 
    required: true, 
    default: "Employee" 
  },
  address: {
    country: {
      type: String,
      default: "India",
      trim: true
    },
    state: {
      type: String,
      trim: true
    },
    city: {
      type: String,
      trim: true
    },
    street: {
      type: String,
      trim: true
    },
    pincode: {
      type: String,
      trim: true
    },
    
  },
  workLocation: {
    type: String,
    trim: true
  },
  organisationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Organisation",
    required: true
  },
  monthlyCreditPoints: {
    type: Number,
    default: 1000,
    min: 0
  },
  status: {
    type: String,
    enum: ["Active", "Inactive", "Suspended", "Terminated"],
    default: "Active"
  },
  isVerified: {
    type: Boolean,
    default: true 
  }
}); 
employeeSchema.statics.findByOrganisation = function(organisationId) {
  return this.find({ organisation: organisationId, status: { $ne: 'Terminated' } });
};
employeeSchema.statics.findActive = function() {
  return this.find({ status: 'Active' });
};

module.exports = mongoose.model('Employee', employeeSchema);
