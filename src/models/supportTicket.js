/**
 * @swagger
 * components:
 *   schemas:
 *     SupportTicket:
 *       type: object
 *       required:
 *         - userId
 *         - category
 *         - subject
 *         - description
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the support ticket
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user who raised the ticket
 *           example: 60d0fe4f5311236168a109c1
 *         bookingId:
 *           type: string
 *           description: Optional ID of the booking associated with this ticket
 *           example: 60d0fe4f5311236168a109c2
 *         category:
 *           type: string
 *           enum: [BOOKING_ISSUE, PAYMENT_DISPUTE, TECHNICAL_ISSUE, OTHER]
 *           description: Category of the support ticket
 *           example: BOOKING_ISSUE
 *         subject:
 *           type: string
 *           description: Subject line of the ticket
 *           example: Unable to check in
 *         description:
 *           type: string
 *           description: Detailed description of the issue
 *           example: I arrived at the venue but the staff said my booking was not in their system.
 *         images:
 *           type: array
 *           items:
 *             type: string
 *           description: Array of image URLs uploaded as evidence
 *           example: ["https://s3.amazonaws.com/bucket/image1.jpg"]
 *         status:
 *           type: string
 *           enum: [OPEN, IN_PROGRESS, RESOLVED, CLOSED]
 *           description: Current status of the ticket
 *           example: OPEN
 *         priority:
 *           type: string
 *           enum: [LOW, MEDIUM, HIGH]
 *           description: Priority level of the ticket
 *           example: MEDIUM
 *         adminResponse:
 *           type: string
 *           description: Response from admin
 *           example: We have investigated and credited your account.
 *         adminId:
 *           type: string
 *           description: ID of the admin who responded
 *           example: 60d0fe4f5311236168a109c3
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the ticket was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the ticket was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const supportTicketSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: false,
      index: true,
    },
    category: {
      type: String,
      enum: ['BOOKING_ISSUE', 'PAYMENT_DISPUTE', 'TECHNICAL_ISSUE', 'OTHER'],
      required: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    images: [
      {
        type: String, // URLs to uploaded images
      },
    ],
    status: {
      type: String,
      enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
      default: 'OPEN',
    },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'MEDIUM',
    },
    adminResponse: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    role: {
      type: String,
      enum: ['professional', 'entity_manager', 'admin' , 'referral_partner' ,'organisation' ],
      required: true,
    },

  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

// Index for efficient querying
supportTicketSchema.index({ status: 1, createdAt: -1 });
supportTicketSchema.index({ userId: 1, createdAt: -1 });

const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
module.exports = SupportTicket;
