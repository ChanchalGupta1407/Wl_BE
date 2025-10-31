const express = require('express');
const router = express.Router();
const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const auth = require('../middlewares/auth');
const { validateRequiredFields } = require('../utils/validationHelpers');

const {
  submitFeedback,
  getFeedbackForEntity,
  replyToFeedback,
  feedbackCountAndRating,
  getFeedbackByBooking,
} = require('../controllers/feedback');

// Reusable validators
const validateBookingId = validateObjectId('bookingId', 'Invalid Booking ID');
const validateRestaurantId = validateObjectId('entityId', 'Invalid Venue'); // Using the pre-defined entity validator
const validateFeedbackId = validateObjectId('feedbackId', 'Invalid Feedback ID');

// Submit feedback for a booking
router.post(
  '/feedback/booking/:bookingId',
  [
    // auth,
    validateRequiredFields(['feedbackText']),
    validateBookingId
  ],
  submitFeedback
);

// Get feedback for a specific booking
router.get('/feedback/:bookingId', validateBookingId, getFeedbackByBooking);

// Get all feedback for an entity with pagination
router.get(
  '/feedback/entity/:entityId',
  validateRestaurantId,
  getFeedbackForEntity
);

// Add a reply to feedback
router.post(
  '/feedback/:feedbackId/reply',
  [
    validateFeedbackId,
    validateRequiredFields(['replyText'])
  ],
  replyToFeedback
);

// Get feedback summary for an entity
router.get(
  '/entity/:entityId/summary',
  validateRestaurantId,
  feedbackCountAndRating
);
module.exports = router;
