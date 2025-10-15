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
    },
    opened: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

const Notification = mongoose.model('Notification', notificationSchema);
module.exports = Notification;
