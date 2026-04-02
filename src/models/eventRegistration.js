const mongoose = require('mongoose');

const EventRegistrationSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    bookedSeats: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    paymentStatus: {
      type: String,
      enum: ['Free', 'Pending', 'Paid', 'Failed'],
      default: 'Free',
    },
    paymentMethod: {
      type: String,
      default: '', // e.g., 'pay-at-venue'
    },
    joinedStatus: {
      type: String,
      enum: ['Confirmed', 'Cancelled'],
      default: 'Confirmed',
    },
  },
  { timestamps: true }
);

// Virtual for accessing user details automatically when populated
EventRegistrationSchema.virtual('user', {
  ref: 'User',
  localField: 'userId',
  foreignField: '_id',
  justOne: true,
});

// Virtual for accessing event details automatically when populated
EventRegistrationSchema.virtual('event', {
  ref: 'Event',
  localField: 'eventId',
  foreignField: '_id',
  justOne: true,
});

// Prevent duplicate registrations for the same event by the same user
EventRegistrationSchema.index({ eventId: 1, userId: 1 }, { unique: true });

EventRegistrationSchema.set('toJSON', { virtuals: true });
EventRegistrationSchema.set('toObject', { virtuals: true });

const EventRegistration = mongoose.model('EventRegistration', EventRegistrationSchema);
module.exports = EventRegistration;
