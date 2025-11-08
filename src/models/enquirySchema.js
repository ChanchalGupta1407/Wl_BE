/**
 * @swagger
 * components:
 *   schemas:
 *     Enquiry:
 *       type: object
 *       required:
 *         - firstName
 *         - email
 *         - phoneNumber
 *         - message
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the enquiry
 *           example: 60d0fe4f5311236168a109c0
 *         firstName:
 *           type: string
 *           description: First name of the person making the enquiry
 *           example: John
 *         lastName:
 *           type: string
 *           description: Last name of the person making the enquiry
 *           example: Doe
 *         email:
 *           type: string
 *           format: email
 *           description: Email address of the person making the enquiry
 *           example: john.doe@example.com
 *         phoneNumber:
 *           type: string
 *           description: Phone number of the person making the enquiry
 *           example: "+919876543210"
 *         message:
 *           type: string
 *           description: The enquiry message
 *           example: I would like to know more about your services.
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the enquiry was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the enquiry was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const enquirySchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: false,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

const Enquiry = mongoose.model('Enquiry', enquirySchema);
module.exports = Enquiry;
