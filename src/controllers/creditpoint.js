const mongoose = require('mongoose');
const { isValidObjectId } = mongoose;
const CreditPoint = require('../models/creditpoint');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');
/**
 * @description Adds new credit points to a user's account, typically associated with a booking.
 * @route POST /api/creditpoints
 * @param {object} req - The request object containing userId, bookingId, and amount.
 * @param {object} res - The response object.
 */
exports.addCreditPoint = asyncErrorHandler(async (req, res) => {
  const { userId, bookingId, amount } = req.body;

  const validationError = validateRequiredFields(req.body, ['userId', 'bookingId', 'amount']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId) || !isValidObjectId(bookingId)) {
    return error(res, 400, 'Invalid User ID or Booking ID.');
  }

  const points = Math.floor(amount);
  const newCredit = new CreditPoint({
    userId,
    bookingId,
    amount,
    points,
  });
  await newCredit.save();
  success(res, 201, 'Credit points added successfully', { data: newCredit });
});
/**
 * @description Retrieves all credit points accumulated by a specific user, along with the associated booking details.
 * @route GET /api/creditpoints/user/:userId
 * @param {object} req - The request object containing the user ID in params.
 * @param {object} res - The response object.
 */
exports.getUserCreditPoints = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  // Get ALL credit points for the user
  const allCredits = await CreditPoint.find({ userId })
    .populate(
      'bookingId',
      'booking_name booking_type booking_start_date booking_end_date total_price original_amount points_discount',
    )
    .sort({ createdAt: -1 })
    .lean();

  if (!allCredits || allCredits.length === 0) {
    return success(res, 200, 'User credit points fetched successfully', {
      totalCreditPoints: 0,
      totalRedeemedPoints: 0,
      totalEarnedPoints: 0,
      bookings: [],
    });
  }

  const results = allCredits.map((credit) => {
    const booking = credit.bookingId;
    const isRedemption = credit.points < 0;
    if (isRedemption) {
      return {
        bookingId: booking?._id || credit._id,
        bookingName: booking?.booking_name || 'Points Redemption',
        bookingType: booking?.booking_type || 'Redemption',
        bookingStartDate: booking?.booking_start_date || credit.createdAt,
        bookingEndDate: booking?.booking_end_date || credit.createdAt,
        bookingAmount: 0,
        creditPoints: 0,
        redeemedPoints: Math.abs(credit.points),
        availablePoints: 0,
        redemptions: [],
        creditedAmount: 0,
        creditedAt: null,
        redeemedAt: credit.createdAt,
        isRedemption: true,
      };
    }

    // Earned points from a booking
    const totalPoints = credit.points || 0;
    const redeemedPoints = credit.redeemedPoints || 0;
    const availablePoints = Math.max(0, totalPoints - redeemedPoints);
    const originalAmount =
      booking?.original_amount ||
      (booking?.total_price ? booking.total_price + (booking?.points_discount || 0) : 0) ||
      credit.amount ||
      0;

    return {
      bookingId: booking?._id || credit._id,
      bookingName: booking?.booking_name || 'Credit Points',
      bookingType: booking?.booking_type || 'N/A',
      bookingStartDate: booking?.booking_start_date || credit.createdAt,
      bookingEndDate: booking?.booking_end_date || credit.createdAt,
      bookingAmount: originalAmount,
      creditPoints: totalPoints,
      redeemedPoints: redeemedPoints,
      availablePoints: availablePoints,
      redemptions: credit.redemptions || [],
      creditedAmount: credit.amount || 0,
      creditedAt: credit.createdAt || null,
      redeemedAt:
        credit.redemptions?.length > 0
          ? credit.redemptions[credit.redemptions.length - 1].redeemedAt
          : null,
      isRedemption: false,
    };
  });
  // Calculate totals
  const totalEarnedPoints = results
    .filter((item) => !item.isRedemption)
    .reduce((sum, b) => sum + b.creditPoints, 0);
  const totalRedeemedPoints = results
    .filter((item) => item.isRedemption)
    .reduce((sum, b) => sum + b.redeemedPoints, 0);
  const totalAvailablePoints = totalEarnedPoints - totalRedeemedPoints;

  success(res, 200, 'User credit points fetched successfully', {
    totalCreditPoints: totalAvailablePoints,
    totalRedeemedPoints,
    totalEarnedPoints,
    bookings: results,
  });
});

/**
 * @description Redeems user's credit points for a booking, possibly combined with cash payment.
 * @route POST /api/creditpoints/redeem
 * @param {object} req - The request object containing userId, pointsToRedeem, and bookingId.
 * @param {object} res - The response object.
 */
exports.redeemPoints = asyncErrorHandler(async (req, res) => {
  const { userId, pointsToRedeem, bookingId } = req.body;

  // Validate required fields
  const validationError = validateRequiredFields(req.body, [
    'userId',
    'pointsToRedeem',
    'bookingId',
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId) || !isValidObjectId(bookingId)) {
    return error(res, 400, 'Invalid User ID or Booking ID.');
  }

  if (pointsToRedeem <= 0) {
    return error(res, 400, 'Points to redeem must be greater than 0');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // getting all credit entries with available points (FIFO - oldest first)
    const creditEntries = await CreditPoint.find({
      userId,
      expiryDate: { $gt: new Date() }, // Only consider non-expired points
      $expr: { $gt: [{ $subtract: ['$points', 'redeemedPoints'] }, 0] },
    })
      .sort('createdAt')
      .session(session);

    if (creditEntries.length === 0) {
      await session.abortTransaction();
      return error(res, 400, 'No credit points available for redemption');
    }

    let remainingPoints = pointsToRedeem;
    const processedCredits = [];

    // Process points redemption
    for (const credit of creditEntries) {
      if (remainingPoints <= 0) break;

      const availablePoints = credit.points - (credit.redeemedPoints || 0);
      const pointsToUse = Math.min(availablePoints, remainingPoints);
      // track processed credits
      processedCredits.push({
        creditId: credit._id,
        pointsUsed: pointsToUse,
        previousRedeemed: credit.redeemedPoints || 0,
        newRedeemed: (credit.redeemedPoints || 0) + pointsToUse,
      });

      // Update credit entry
      credit.redeemedPoints = (credit.redeemedPoints || 0) + pointsToUse;
      credit.redemptions.push({
        bookingId: bookingId,
        points: pointsToUse,
        amount: pointsToUse,
        redeemedAt: new Date(),
      });
      await credit.save({ session });

      remainingPoints -= pointsToUse;
    }

    if (remainingPoints > 0) {
      await session.abortTransaction();
      return error(res, 400, 'Not enough credit points available');
    }
    // Create negative entry to track redemption
    const pointsRedeemed = pointsToRedeem - remainingPoints; // Actual points used
    await CreditPoint.create(
      [
        {
          userId: userId,
          bookingId: bookingId,
          amount: 0,
          points: -pointsRedeemed,
          redeemedPoints: pointsRedeemed,
          redemptions: [
            {
              bookingId: bookingId,
              points: pointsRedeemed,
              amount: pointsRedeemed,
              redeemedAt: new Date(),
            },
          ],
        },
      ],
      { session },
    );

    await session.commitTransaction();

    success(res, 200, 'Points redeemed successfully', {
      pointsRedeemed: pointsToRedeem - remainingPoints,
      pointsDiscount: pointsToRedeem - remainingPoints,
      bookingId,
      processedCredits,
      remainingPoints: remainingPoints > 0 ? remainingPoints : 0,
    });
  } catch (err) {
    await session.abortTransaction();
    console.error('Error redeeming points:', err);
    error(res, 500, 'Error redeeming points: ' + (err.message || 'Internal server error'));
  } finally {
    session.endSession();
  }
});
