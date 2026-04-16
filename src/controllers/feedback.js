const mongoose = require('mongoose');
const Feedback = require('../models/feedback');
const Entity = require('../models/entity');
const Booking = require('../models/booking');
const User = require('../models/user');
const Reply = require('../models/reply');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');

/**
 * @description Allows a professional to submit feedback for a completed booking.
 * @route POST /api/feedback
 * @param {object} req - The request object containing bookingId, feedbackText, rating, and isAnonymous.
 * @param {object} res - The response object.
 */
exports.submitFeedback = asyncErrorHandler(async (req, res) => {
  const { feedbackText, ratings, isAnonymous = false } = req.body;
  const { bookingId } = req.params;
  const userId = req.user.user_id; // Get user ID from authenticated request

  // Check if booking exists and is completed
  const booking = await Booking.findOne({
    _id: bookingId,
    booking_status: 'COMPLETED',
  }).lean();

  if (!booking) {
    return error(res, 404, 'Booking not found or not completed.');
  }

  // Verify the booking belongs to the authenticated user
  if (booking.user_id.toString() !== userId.toString()) {
    return error(res, 403, 'Only the user who made this booking can submit feedback.');
  }

  // Set default ratings if not provided
  const defaultRating = 5;
  const finalRatings = {
    workspaceExperience:
      ratings?.workspaceExperience >= 1 && ratings.workspaceExperience <= 5
        ? ratings.workspaceExperience
        : defaultRating,
    foodExperience:
      ratings?.foodExperience >= 1 && ratings.foodExperience <= 5
        ? ratings.foodExperience
        : defaultRating,
    overallExperience:
      ratings?.overallExperience >= 1 && ratings.overallExperience <= 5
        ? ratings.overallExperience
        : defaultRating,
  };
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
    ratings: finalRatings,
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
      { new: true, session },
    );

    // Update entity's average rating
    await updateEntityRating(booking.entity_id, session);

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
 * @description Checks if the authenticated user has any completed bookings pending feedback.
 * @route GET /api/feedback/pending
 * @access Private (Professional users)
 */
exports.getPendingFeedback = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  // Find most recent COMPLETED bookings
  const completedBookings = await Booking.find({
    user_id: userId,
    booking_status: 'COMPLETED',
  })
    .sort({ ends_at: -1 })
    .limit(5)
    .populate('entity_id', 'name')
    .lean();

  if (!completedBookings.length) {
    return success(res, 200, 'No pending feedback', { hasPending: false });
  }

  // Batch feedback check — single query
  const bookingIds = completedBookings.map((b) => b._id);
  const existingFeedbacks = await Feedback.find({ bookingId: { $in: bookingIds } })
    .select('bookingId')
    .lean();
  const feedbackBookingIds = new Set(existingFeedbacks.map((f) => f.bookingId.toString()));

  // Find first booking without feedback
  const pendingBooking = completedBookings.find((b) => !feedbackBookingIds.has(b._id.toString()));

  if (pendingBooking) {
    return success(res, 200, 'Pending feedback found', {
      hasPending: true,
      booking: {
        _id: pendingBooking._id,
        entityName: pendingBooking.entity_id?.name || 'Unknown Venue',
        starts_at: pendingBooking.starts_at,
        ends_at: pendingBooking.ends_at,
        booking_type: pendingBooking.booking_type,
      },
    });
  }

  // All recent bookings have feedback
  success(res, 200, 'No pending feedback', { hasPending: false });
});

/**
 * Helper function to update entity's average rating
 */
async function updateEntityRating(entityId, session = null) {
  // Convert entityId to ObjectId if it's a string
  const entityObjectId =
    typeof entityId === 'string' ? new mongoose.Types.ObjectId(entityId) : entityId;

  const result = await Feedback.aggregate([
    { $match: { entityId: entityObjectId } },
    {
      $group: {
        _id: null,
        workspaceAvg: { $avg: '$ratings.workspaceExperience' },
        foodAvg: { $avg: '$ratings.foodExperience' },
        overallAvg: { $avg: '$ratings.overallExperience' },
        count: { $sum: 1 },
      },
    },
  ]).session(session);

  if (result.length > 0) {
    const { workspaceAvg, foodAvg, overallAvg, count } = result[0];
    const averageRating = (workspaceAvg + foodAvg + overallAvg) / 3;

    await Entity.findByIdAndUpdate(
      entityObjectId,
      {
        averageRating: parseFloat(averageRating.toFixed(1)),
        feedbackCount: count,
        'ratings.workspace': parseFloat(workspaceAvg.toFixed(1)),
        'ratings.food': parseFloat(foodAvg.toFixed(1)),
        'ratings.overall': parseFloat(overallAvg.toFixed(1)),
      },
      { session },
    );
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

  const feedback = await Feedback.findOne({
    bookingId,
    userId,
  })
    .populate('entityId', 'name')
    .lean();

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
  const search = req.query.search || '';
  const ratingFilter = req.query.rating; // e.g., '5', '4', '3'
  const categoryFilter = req.query.category; // e.g., 'food', 'workspace', 'overall'
  const userTypeFilter = req.query.userType; // e.g., 'customer', 'partner'

  const entityObjectId = new mongoose.Types.ObjectId(entityId);

  const matchQuery = { entityId: entityObjectId };

  if (search) {
    matchQuery.$or = [
      { feedbackText: { $regex: search, $options: 'i' } },
      { 'userId.name': { $regex: search, $options: 'i' } }, // Assuming userId is populated and has a name field
      { 'entityId.name': { $regex: search, $options: 'i' } }, // Assuming entityId is populated and has a name field
    ];
  }

  if (ratingFilter) {
    // Assuming ratingFilter is a single number (e.g., '4') and we want to match feedbacks with overallExperience >= that number
    matchQuery['ratings.overallExperience'] = { $gte: parseInt(ratingFilter) };
  }

  if (categoryFilter) {
    // This part might need more specific logic depending on how categories are stored and filtered
    // For now, let's assume a simple match if category is directly stored in feedback
    // If categories are more complex (e.g., an array), this will need adjustment
    matchQuery.category = categoryFilter;
  }

  if (userTypeFilter) {
    // This will require populating userId and then filtering based on userType
    // We'll handle this in the aggregation pipeline
  }

  const pipeline = [
    { $match: matchQuery },
    {
      $lookup: {
        from: 'users',
        localField: 'userId',
        foreignField: '_id',
        as: 'userId',
      },
    },
    { $unwind: '$userId' },
    { $match: { 'userId.isAnonymous': { $ne: true } } }, // Filter out anonymous users
  ];

  if (userTypeFilter) {
    pipeline.push({ $match: { 'userId.userType': userTypeFilter } });
  }

  pipeline.push(
    {
      $lookup: {
        from: 'entities',
        localField: 'entityId',
        foreignField: '_id',
        as: 'entityId',
      },
    },
    { $unwind: '$entityId' },
    {
      $lookup: {
        from: 'bookings',
        localField: 'bookingId',
        foreignField: '_id',
        as: 'bookingId',
      },
    },
    { $unwind: '$bookingId' },
    {
      $project: {
        _id: 1,
        feedbackText: 1,
        ratings: 1,
        createdAt: 1,
        updatedAt: 1,
        'userId.name': 1,
        'userId.email': 1,
        'userId.profilePicture': 1,
        'userId.userType': 1,
        'entityId.name': 1,
        'bookingId.starts_at': 1,
        'bookingId.ends_at': 1,
      },
    },
    { $sort: { createdAt: -1 } },
    { $skip: (page - 1) * limit },
    { $limit: limit },
  );

  const feedback = await Feedback.aggregate(pipeline);

  // Get total count for pagination (without skip and limit)
  const countPipeline = [
    { $match: matchQuery },
    {
      $lookup: {
        from: 'users',
        localField: 'userId',
        foreignField: '_id',
        as: 'userId',
      },
    },
    { $unwind: '$userId' },
    { $match: { 'userId.isAnonymous': { $ne: true } } },
  ];

  if (userTypeFilter) {
    countPipeline.push({ $match: { 'userId.userType': userTypeFilter } });
  }

  countPipeline.push({ $count: 'total' });

  const totalResult = await Feedback.aggregate(countPipeline);
  const totalFeedback = totalResult.length > 0 ? totalResult[0].total : 0;

  success(res, 200, 'Successfully fetched feedbacks', {
    data: feedback,
    currentPage: page,
    totalPages: Math.ceil(totalFeedback / limit),
    totalFeedback,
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

  // const validationError = validateRequiredFields(req.body, ['replyText']);
  // if (validationError) {
  //   return error(res, 400, validationError);
  // }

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

  const entity = await Entity.findById(entityId).select('feedbackCount averageRating').lean();
  success(res, 200, 'Feedback summary fetched successfully', {
    feedbackCount: entity.feedbackCount,
    averageRating: entity.averageRating,
  });
});
// Exports are already defined using exports.functionName
