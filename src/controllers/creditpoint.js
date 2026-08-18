const mongoose = require('mongoose');
const { isValidObjectId } = mongoose;
const CreditPoint = require('../models/creditpoint');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');
const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers'); // Import the helper
const { creditsToInr, CREDIT_VALUE_INR } = require('../config/creditConfig');
const { buildPublicCreditConfig } = require('./creditConfigController');

/**
 * @description Creates a new CreditPoint entry for a user.
 * This is a generic function to add or deduct points.
 * @route POST /api/creditpoints
 * @param {object} req - The request object containing userId, points, source, sourceId, onModel, remarks, and expiryDate.
 * @param {object} res - The response object.
 */
const createCreditPointEntry = asyncErrorHandler(async (req, res) => {
  const { userId, points, source, sourceId, onModel, remarks, expiryDate } = req.body;

  const validationError = validateRequiredFields(req.body, ['userId', 'points', 'source']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }
  if (sourceId && !isValidObjectId(sourceId)) {
    return error(res, 400, 'Invalid Source ID.');
  }

  const newCreditEntry = await CreditPoint.create({
    userId,
    points, // Can be positive for earning, negative for spending
    source,
    sourceId,
    onModel,
    remarks,
    expiryDate: expiryDate || null,
    status: 'ACTIVE', // All new entries are active by default
  });

  success(res, 201, 'Credit point entry created successfully', { data: newCreditEntry });
});
/**
 * @description Retrieves a user's total active credit balance by aggregating CreditPoint entries.
 * This is the canonical way to get a user's credit balance.
 * @route GET /api/creditpoints/user/:userId/balance
 * @param {object} req - The request object containing the user ID in params.s
 * @param {object} res - The response object.
 */
const getUserCreditBalance = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const creditPointsResult = await CreditPoint.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        status: 'ACTIVE',
        expiryDate: { $gt: new Date() },
      },
    },
    {
      $group: {
        _id: null,
        totalAvailablePoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } },
      },
    },
  ]);

  const creditBalance =
    creditPointsResult.length > 0 ? creditPointsResult[0].totalAvailablePoints : 0;

  success(res, 200, 'User credit balance fetched successfully', {
    creditBalance,
    creditBalanceInINR: creditsToInr(creditBalance),
    creditValueInINR: CREDIT_VALUE_INR,
    creditConfig: buildPublicCreditConfig(),
  });
});

/**
 * @description Retrieves the detailed history of a user's credit point movements.
 * @route GET /api/creditpoints/user/:userId/history
 * @param {object} req - The request object containing the user ID in params.
 * @param {object} res - The response object.
 */
const getUserCreditHistory = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const limitNum = parseInt(limit, 10);
  const skipNum = (parseInt(page, 10) - 1) * limitNum;

  const history = await CreditPoint.find({ userId })
    .populate({
      path: 'bookingId',
      select:
        'booking_name booking_type starts_at ends_at total_price no_of_guests booking_status payment_status payment_id points_redeemed redeemPointsValue',
      populate: {
        path: 'entity_id',
        select: 'name address',
        populate: {
          path: 'address',
          select: 'formattedAddress street city state pincode country',
        },
      },
    })
    .populate({
      path: 'sourceId',
      select:
        'booking_name booking_type starts_at ends_at total_price no_of_guests booking_status payment_status payment_id points_redeemed redeemPointsValue',
      model: 'Booking',
      populate: {
        path: 'entity_id',
        select: 'name address',
        populate: {
          path: 'address',
          select: 'formattedAddress street city state pincode country',
        },
      },
    })
    .sort({ createdAt: -1 })
    .skip(skipNum)
    .limit(limitNum)
    .lean();

  const count = await CreditPoint.countDocuments({ userId });

  success(res, 200, 'User credit history fetched successfully', {
    data: history,
    totalPages: Math.ceil(count / limitNum),
    currentPage: parseInt(page, 10),
  });
});

module.exports = {
  createCreditPointEntry,
  getUserCreditBalance,
  getUserCreditHistory,
};
