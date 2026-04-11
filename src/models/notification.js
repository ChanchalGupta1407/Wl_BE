/**
 * @swagger
 * components:
 *   schemas:
 *     Notification:
 *       type: object
 *       required:
 *         - type
 *         - message
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the notification
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user receiving the notification
 *           example: 60d0fe4f5311236168a109c1
 *         bookingId:
 *           type: string
 *           description: ID of the booking associated with the notification (if any)
 *           example: 60d0fe4f5311236168a109c2
 *         type:
 *           type: string
 *           description: Type of notification (e.g., booking_confirmation, promotional)
 *           example: booking_confirmation
 *         read:
 *           type: boolean
 *           description: Indicates if the notification has been read
 *           example: false
 *         message:
 *           type: string
 *           description: The content of the notification message
 *           example: Your booking has been confirmed.
 *         deliveryStatus:
 *           type: object
 *           properties:
 *             fcm:
 *               type: object
 *               properties:
 *                 status: { type: string, enum: [PENDING, SENT, FAILED, SKIPPED], example: "SENT" }
 *                 response: { type: object, description: "FCM service response" }
 *             email:
 *               type: object
 *               properties:
 *                 status: { type: string, enum: [PENDING, SENT, FAILED, SKIPPED], example: "SENT" }
 *                 response: { type: object, description: "Email service response" }
 *             socket:
 *               type: object
 *               properties:
 *                 status: { type: string, enum: [PENDING, EMITTED, FAILED, SKIPPED], example: "EMITTED" }
 *                 response: { type: object, description: "Socket.IO emit response" }
 *           description: Status of notification delivery across different channels
 *         opened:
 *           type: boolean
 *           description: Indicates if the notification has been opened in-app
 *           example: false
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the notification was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the notification was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
    },
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    read: {
      type: Boolean,
      default: false,
    },
    message: {
      type: String,
      required: true,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    deliveryStatus: {
      fcm: {
        status: {
          type: String,
          enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'],
          default: 'PENDING',
        },
        response: Object, // Store FCM response or error
      },
      email: {
        status: {
          type: String,
          enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'],
          default: 'PENDING',
        },
        response: Object, // Store email service response or error
      },
      socket: {
        status: {
          type: String,
          enum: ['PENDING', 'EMITTED', 'FAILED', 'SKIPPED'],
          default: 'PENDING',
        },
        response: Object, // Store socket.io emit status or error
      },
      whatsapp: {
        status: {
          type: String,
          enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'],
          default: 'PENDING',
        },
        response: Object, // Store Twilio WhatsApp response or error
      },
    },
    opened: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

// Indexes for notification feed queries
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, opened: 1 });

const Notification = mongoose.model('Notification', notificationSchema);
module.exports = Notification;
