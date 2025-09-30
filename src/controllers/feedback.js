const mongoose = require('mongoose');
const Feedback = require('../models/feedback');
const Entity = require('../models/entity');
const Booking = require('../models/booking');
const User = require('../models/user');
const Reply = require("../models/reply");
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Allows a professional to submit feedback for a completed booking.
 * @route POST /api/feedback
 * @param {object} req - The request object containing bookingId, feedbackText, rating, and isAnonymous.
 * @param {object} res - The response object.
 */
exports.submitFeedback = asyncErrorHandler(async (req, res) => {
  const { bookingId, feedbackText, ratings, isAnonymous = false } = req.body;
  const userId = req.user.user_id; // Get user ID from authenticated request

  // Validate required fields
  const validationError = validateRequiredFields(req.body, ['bookingId', 'feedbackText']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  // Validate ObjectIDs
  if (!isValidObjectId(bookingId) || (userId && !isValidObjectId(userId))) {
    return error(res, 400, 'Invalid Booking ID or User ID.');
  }

  // Set default ratings if not provided
  const defaultRating = 5;
  const finalRatings = {
    workspaceExperience: (ratings?.workspaceExperience >= 1 && ratings.workspaceExperience <= 5) 
      ? ratings.workspaceExperience 
      : defaultRating,
    foodExperience: (ratings?.foodExperience >= 1 && ratings.foodExperience <= 5) 
      ? ratings.foodExperience 
      : defaultRating,
    overallExperience: (ratings?.overallExperience >= 1 && ratings.overallExperience <= 5) 
      ? ratings.overallExperience 
      : defaultRating
  };
  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID in authentication token.');
  }

  // Check if booking exists and is completed
  const booking = await Booking.findOne({
    _id: bookingId,
    booking_status: 'COMPLETED'
  });

  if (!booking) {
    return error(res, 404, 'No completed booking found with this ID.');
  }

  // Verify the booking belongs to the authenticated user
  if (booking.user_id.toString() !== userId.toString()) {
    return error(res, 403, 'Only the user who made this booking can submit feedback.');
  }

  // Check if feedback already exists for this booking
  const existingFeedback = await Feedback.findOne({ bookingId });
  if (existingFeedback) {
    return error(res, 400, 'Feedback already submitted for this booking.');
  }
  // Create and save the feedback
  const feedback = new Feedback({
    userId,
    entityId: booking.entity_id,
    bookingId,
    feedbackText,
    ratings: finalRatings
  });

  // Start a session for transaction
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // Save the feedback
    await feedback.save({ session });

    // Add feedback to entity's feedback array
    await Entity.findByIdAndUpdate(
      booking.entity_id,
      { $push: { feedback: feedback._id } },
      { new: true, session }
    );

    // Update entity's average rating
    await updateEntityRating(booking.entity_id);

    // Commit the transaction
    await session.commitTransaction();
    session.endSession();

    success(res, 201, 'Feedback submitted successfully', { feedback });
  } catch (error) {
    // If any error occurs, abort the transaction
    await session.abortTransaction();
    session.endSession();
    throw error; // This will be caught by the asyncErrorHandler
  }
});

/**
 * Helper function to update entity's average rating
 */
async function updateEntityRating(entityId) {
  // Convert entityId to ObjectId if it's a string
  const entityObjectId = typeof entityId === 'string' ? new mongoose.Types.ObjectId(entityId) : entityId;
  
  const result = await Feedback.aggregate([
    { $match: { entityId: entityObjectId } },
    { 
      $group: { 
        _id: null, 
        workspaceAvg: { $avg: '$ratings.workspaceExperience' },
        foodAvg: { $avg: '$ratings.foodExperience' },
        overallAvg: { $avg: '$ratings.overallExperience' },
        count: { $sum: 1 }
      } 
    }
  ]);

  if (result.length > 0) {
    const { workspaceAvg, foodAvg, overallAvg, count } = result[0];
    const averageRating = (workspaceAvg + foodAvg + overallAvg) / 3;
    
    await Entity.findByIdAndUpdate(entityObjectId, {
      averageRating: parseFloat(averageRating.toFixed(1)),
      feedbackCount: count,
      'ratings.workspace': parseFloat(workspaceAvg.toFixed(1)),
      'ratings.food': parseFloat(foodAvg.toFixed(1)),
      'ratings.overall': parseFloat(overallAvg.toFixed(1))
    });
  }
}

/**
 * @description Retrieves feedback for a specific booking
 * @route GET /api/feedback/booking/:bookingId
 * @param {object} req - The request object containing the booking ID in params
 * @param {object} res - The response object
 */
exports.getFeedbackByBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.user_id;

  if (!isValidObjectId(bookingId)) {
    return error(res, 400, 'Invalid Booking ID.');
  }

  const feedback = await Feedback.findOne({ 
    bookingId,
    userId 
  }).populate('entityId', 'name');

  if (!feedback) {
    return error(res, 404, 'No feedback found for this booking.');
  }

  success(res, 201, 'Feedback retrieved successfully', { feedback });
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

  // First find the entity and populate its feedback
  const entity = await Entity.findById(entityId)
    .select('feedback')
    .populate({
      path: 'feedback',
      populate: [
        {
          path: 'userId',
          select: 'name email profilePicture',
          match: { isAnonymous: { $ne: true } } // Only populate if not anonymous
        },
        {
          path: 'bookingId',
          select: 'booking_start_date booking_end_date'
        }
      ],
      options: {
        sort: { createdAt: -1 }, // Sort by newest first
        limit: limit,
        skip: (page - 1) * limit
      }
    });

  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  // Get total feedback count for pagination
  const totalFeedback = entity.feedback.length;
  
  // Convert feedback documents to plain objects
  const feedbackData = entity.feedback.map(fb => fb.toObject());

  success(res, 200, 'Successfully fetched feedbacks', {
    data: feedbackData,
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