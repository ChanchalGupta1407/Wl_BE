const express = require('express');
const router = express.Router();
const {submitFeedback, getFeedbackForEntity, replyToFeedback, feedbackCountAndRating, addEntity } = require('../controllers/feedback')

router.post("/feedback", submitFeedback);
router.get("/entity/:entityId/feedback", getFeedbackForEntity);
router.post("/feedback/:feedbackId/reply", replyToFeedback);
router.get("/entity/:entityId/summary", feedbackCountAndRating);
router.post("/entity", addEntity);

module.exports = router;