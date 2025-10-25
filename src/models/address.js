const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
  {
    street: {
      type: String,
      trim: true,
    },
    city: {
      type: String,
      trim: true,
    },
    state: {
      type: String,
      trim: true,
    },
    pincode: {
      type: String,
      trim: true,
    },
    country: {
      type: String,
      default: 'India',
      trim: true,
    },
    formattedAddress: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true },
);

addressSchema.pre('save', function (next) {
  const addressComponents = [
    this.street,
    this.city,
    this.state,
    this.pincode,
    this.country,
  ].filter(Boolean);
  this.formattedAddress = addressComponents.join(', ');
  next();
});

module.exports = mongoose.model('Address', addressSchema);
