const mongoose = require('mongoose');
const CreditPoint = require('../models/creditpoint');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Adds new credit points to a user's account, typically associated with a booking.
 * @route POST /api/creditpoints
 * @param {object} req - The request object containing userId, booking_id, and amount.
 * @param {object} res - The response object.
 */
exports.addCreditPoint = asyncErrorHandler(async (req, res) => {
  const { userId, booking_id, amount } = req.body;

  const validationError = validateRequiredFields(req.body, ['userId', 'booking_id', 'amount']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(userId) || !isValidObjectId(booking_id)) {
    return error(res, 400, 'Invalid User ID or Booking ID.');
  }

  const points = Math.floor(amount);
  const newCredit = new CreditPoint({
    userId,
    booking_id,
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
    .populate('booking_id', 'booking_name booking_type booking_start_date booking_end_date total_price original_amount points_discount')
    .sort({ date: -1 })
    .lean();

  if (!allCredits || allCredits.length === 0) {
    return success(res, 200, 'User credit points fetched successfully', {
      totalCreditPoints: 0,
      totalRedeemedPoints: 0,
      bookings: [],
    });
  }

  const results = allCredits.map(credit => {
    const booking = credit.booking_id;
    const isRedemption = credit.points < 0 || credit.redeemedPoints > 0;
    
    // For redemption records, we need to handle them differently
    if (isRedemption) {
      return {
        bookingId: credit._id, // Use credit ID for redemption records
        bookingName: 'Points Redemption',
        bookingType: 'Redemption',
        bookingStartDate: credit.date,
        bookingEndDate: credit.date,
        bookingAmount: 0,
        creditPoints: 0,
        redeemedPoints: Math.abs(credit.points) || credit.redeemedPoints,
        availablePoints: 0,
        redemptions: credit.redemptions || [],
        creditedAmount: 0,
        creditedAt: null,
        redeemedAt: credit.redemptions?.[0]?.redeemedAt || credit.date,
        isRedemption: true
      };
    }

    // For earned points (normal booking credits)
    const totalPoints = credit.points || 0;
    const redeemedPoints = credit.redemptions?.reduce((sum, r) => sum + (r.amount || r.points), 0) || 0;
    const availablePoints = Math.max(0, totalPoints - redeemedPoints);
    const originalAmount = booking?.original_amount || 
                          (booking?.total_price + (booking?.points_discount || 0)) || 
                          credit.amount;

    return {
      bookingId: booking?._id || credit._id,
      bookingName: booking?.booking_name || 'Credit Points',
      bookingType: booking?.booking_type,
      bookingStartDate: booking?.booking_start_date || credit.date,
      bookingEndDate: booking?.booking_end_date || credit.date,
      bookingAmount: originalAmount,
      creditPoints: totalPoints,
      redeemedPoints: redeemedPoints,
      availablePoints: availablePoints,
      redemptions: credit.redemptions || [],
      creditedAmount: credit.amount || 0,
      creditedAt: credit.date || null,
      redeemedAt: credit.redemptions?.length > 0 ? credit.redemptions[credit.redemptions.length - 1].redeemedAt : null,
      isRedemption: false
    };
  });
  // Filter out null results and calculate totals
  const validResults = results.filter(item => item !== null);
  const totalEarnedPoints = validResults
    .filter(item => !item.isRedemption)
    .reduce((sum, b) => sum + b.creditPoints, 0);
    
  const totalRedeemedPoints = validResults
    .reduce((sum, b) => sum + b.redeemedPoints, 0);
    
  const totalAvailablePoints = totalEarnedPoints - totalRedeemedPoints;

  success(res, 200, 'User credit points fetched successfully', {
    totalCreditPoints: totalAvailablePoints,
    totalRedeemedPoints,
    totalEarnedPoints,
    bookings: validResults,
  });
});

/**
 * @description Redeems user's credit points for a booking, possibly combined with cash payment.
 * @route POST /api/creditpoints/redeem
 * @param {object} req - The request object containing userId, pointsToUse, and totalAmount.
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
      $expr: { $gt: [{ $subtract: ['$points', '$redeemedPoints'] }, 0] }
    }).sort('date').session(session);

    if (creditEntries.length === 0) {
      await session.abortTransaction();
      return error(res, 400, 'No credit points available for redemption');
    }

    let remainingPoints = pointsToRedeem;
    const processedCredits = [];

    // Process points redemption
    for (const credit of creditEntries) {
      if (remainingPoints <= 0) break;

      const availablePoints = credit.points - credit.redeemedPoints;
      const pointsToUse = Math.min(availablePoints, remainingPoints);

      // Update credit entry
      credit.redeemedPoints += pointsToUse;
      credit.redemptions.push({
        amount: pointsToUse,
        points: pointsToUse,
        bookingId: bookingId,
        redeemedAt: new Date()
      });
      
      await credit.save({ session });
      
      processedCredits.push({
        creditId: credit._id,
        pointsUsed: pointsToUse
      });

      remainingPoints -= pointsToUse;
    }

    if (remainingPoints > 0) {
      await session.abortTransaction();
      return error(res, 400, 'Not enough credit points available');
    }
    // negative entry to track redemption
    await CreditPoint.create([{
      userId: userId,
      booking_id: bookingId,
      amount: 0,
      points: -pointsToRedeem,
      redeemedPoints: pointsToRedeem,
      date: new Date(),
    }], { session });

    await session.commitTransaction();

    success(res, 200, 'Points redeemed successfully', {
      pointsRedeemed: pointsToRedeem,
      pointsDiscount: pointsToRedeem, 
      bookingId,
      processedCredits
    });
  } catch (err) {
    await session.abortTransaction();
    console.error('Error redeeming points:', err);
    error(res, 500, 'Error redeeming points: ' + (err.message || 'Internal server error'));
  } finally {
    session.endSession();
  }
});
