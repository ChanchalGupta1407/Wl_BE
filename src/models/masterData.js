/**
 * @swagger
 * components:
 *   schemas:
 *     MasterData:
 *       type: object
 *       required:
 *         - type
 *         - value
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the master data entry
 *           example: 60d0fe4f5311236168a109c0
 *         type:
 *           type: string
 *           enum: [Category, Cuisine, Amenity, SpaceType, TableType, SubscriptionPlan, FeedbackType, Highlight]
 *           description: The category or type of master data
 *           example: Amenity
 *         value:
 *           type: string
 *           description: The actual value of the master data entry
 *           example: Free Wifi
 *         description:
 *           type: string
 *           description: A brief description of the master data entry
 *           example: High-speed internet access for guests.
 *         icon:
 *           type: string
 *           description: URL or name of an icon associated with the entry
 *           example: wifi-icon.png
 *         isActive:
 *           type: boolean
 *           description: Indicates if the master data entry is active
 *           example: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the master data entry was created
 *           example: 2025-12-01T10:00:00.000Z
 */
const mongoose = require('mongoose');

const masterDataSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    trim: true,
    enum: [
      'Category',
      'Cuisine',
      'Amenity',
      'SpaceType',
      'TableType',
      'SubscriptionPlan',
      'FeedbackType',
      'Highlight',
    ], // Example types
  },
  value: {
    type: String,
    required: true,
    trim: true,
    unique: false, // Changed to false as uniqueness will be handled by compound index
  },
  description: {
    type: String,
    trim: true,
  },
  icon: {
    type: String,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

masterDataSchema.index({ type: 1, value: 1 }, { unique: true });

module.exports = mongoose.model('MasterData', masterDataSchema);
