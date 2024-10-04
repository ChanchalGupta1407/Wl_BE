const express = require('express');
const router = express.Router();
const {submitFeedback, getFeedbackForRestaurant, replyToFeedback, feedbackCountAndRating, addRestaurant } = require('../controllers/feedback')

router.post("/feedback", submitFeedback);
router.get("/restaurant/:restaurantId/feedback", getFeedbackForRestaurant);
router.post("/feedback/:feedbackId/reply", replyToFeedback);
router.get("/restaurant/:restaurantId/summary", feedbackCountAndRating);
router.post("/restaurant", addRestaurant);

module.exports = router;