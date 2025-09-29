const express = require('express');
const router = express.Router();
const { 
  submitFeedback, 
  getFeedbackForEntity, 
  replyToFeedback, 
  feedbackCountAndRating,
  getFeedbackByBooking
} = require('../controllers/feedback');

// Protected routes (require authentication)
router.post("/feedback", submitFeedback);
router.get("/feedback/:bookingId", getFeedbackByBooking);
router.get("/entity/:entityId/feedback", getFeedbackForEntity);
router.post("/feedback/:feedbackId/reply", replyToFeedback);
router.get("/entity/:entityId/summary", feedbackCountAndRating);
module.exports = router;