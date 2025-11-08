/**
 * @swagger
 * components:
 *   schemas:
 *     Address:
 *       type: object
 *       required:
 *         - street
 *         - city
 *         - state
 *         - pincode
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the address
 *           example: 60d0fe4f5311236168a109c0
 *         street:
 *           type: string
 *           description: Street address
 *           example: 123 Main St
 *         city:
 *           type: string
 *           description: City
 *           example: Bangalore
 *         state:
 *           type: string
 *           description: State
 *           example: Karnataka
 *         pincode:
 *           type: string
 *           description: Postal code
 *           example: 560001
 *         country:
 *           type: string
 *           description: Country
 *           example: India
 *         formattedAddress:
 *           type: string
 *           description: Automatically generated full address string
 *           example: 123 Main St, Bangalore, Karnataka, 560001, India
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the address was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the address was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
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
