const Feedback = require('../models/feedback');
const Entity = require('../models/entity');
const Reply = require("../models/reply")
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');


/**
 * @description Allows a user to submit feedback and a rating for a specific entity.
 * @route POST /api/feedback
 * @param {object} req - The request object containing userId, entityId, feedbackText, and rating.
 * @param {object} res - The response object.
 */
exports.submitFeedback = asyncErrorHandler(async (req, res) => {
  const { userId, entityId, feedbackText, rating } = req.body;

  const validationError = validateRequiredFields(req.body, ['userId', 'entityId', 'feedbackText', 'rating']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId) || !isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid User ID or Entity ID.');
  }

  const feedback = new Feedback({
    userId,
    entityId,
    feedbackText,
    rating
  });
  await feedback.save()
  // const entity = await Entity.findById(entityId);
  // await entity.updateRating(rating);
  success(res, 201, 'Feedback Submitted Successfully', { feedback });
});

/**
 * @description Retrieves all feedback entries for a specific entity, with pagination.
 * @route GET /api/feedback/entity/:entityId
 * @param {object} req - The request object containing the entity ID in params and optional page/limit query parameters.
 * @param {object} res - The response object.
 */
exports.getFeedbackForEntity = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const feedback = await Feedback.find({ entityId })
    .populate("userId")
    .populate('entityId')
    .limit(limit)
    .skip((page - 1) * limit);
  const totalFeedback = await Feedback.countDocuments({ entityId });
  success(res, 200, "Successfully fetched feedbacks", {
    data: feedback,
    currentPage: page,
    totalPages: Math.ceil(totalFeedback / limit),
    totalFeedback
  });
});
/**
 * @description Allows an entity to reply to a specific feedback entry.
 * @route POST /api/feedback/:feedbackId/reply
 * @param {object} req - The request object containing the feedback ID in params and replyText in body.
 * @param {object} res - The response object.
 */
exports.replyToFeedback = asyncErrorHandler(async (req, res) => {
  const { feedbackId } = req.params;
  const { replyText } = req.body;

  const validationError = validateRequiredFields(req.body, ['replyText']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(feedbackId)) {
    return error(res, 400, 'Invalid Feedback ID.');
  }

  const reply = new Reply({ feedbackId, replyText });
  await reply.save();
  // const feedback = await Feedback.findById(feedbackId);
  // feedback.replies.push(reply);
  // await feedback.save();
  success(res, 201, 'Reply added successfully', { data: reply });
});
/**
 * @description Retrieves the total feedback count and average rating for a specific entity.
 * @route GET /api/feedback/summary/:entityId
 * @param {object} req - The request object containing the entity ID in params.
 * @param {object} res - The response object.
 */
exports.feedbackCountAndRating = asyncErrorHandler(async (req, res) => {
  const { entityId } = req.params;

  if (!isValidObjectId(entityId)) {
    return error(res, 400, 'Invalid Entity ID.');
  }

  const entity = await Entity.findById(entityId).select('feedbackCount averageRating');
  success(res, 200, 'Feedback summary fetched successfully', {
    feedbackCount: entity.feedbackCount,
    averageRating: entity.averageRating
  });
});
// Exports are already defined using exports.functionName