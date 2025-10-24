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

  const bookings = await Booking.find({ user_id: userId })
    .select('_id booking_start_date booking_end_date booking_name booking_type total_price')
    .lean();

  if (!bookings || bookings.length === 0) {
    return error(res, 404, 'No bookings found');
  }

  const results = await Promise.all(
    bookings.map(async (booking) => {
      const credits = await CreditPoint.findOne({ userId, booking_id: booking._id })
        .select('points amount date');

      // Get the original amount from the booking document
      const originalAmount = booking.original_amount || (booking.total_price + (booking.points_discount || 0));
      return {
        bookingId: booking._id,
        bookingName: booking.booking_name,
        bookingType: booking.booking_type,
        bookingStartDate: booking.booking_start_date,
        bookingEndDate: booking.booking_end_date,
        bookingAmount: originalAmount, // Show original amount before points were applied
        creditPoints: credits ? credits.points : 0,
        creditedAmount: credits ? credits.amount : 0,
        creditedAt: credits ? credits.date : null,
      };
    }),
  );

  success(res, 200, 'User credit points fetched successfully', {
    totalCreditPoints: results.reduce((sum, b) => sum + b.creditPoints, 0),
    bookings: results,
  });
});

/**
 * @description Redeems user's credit points for a booking, possibly combined with cash payment.
 * @route POST /api/creditpoints/redeem
 * @param {object} req - The request object containing userId, pointsToUse, and totalAmount.
 * @param {object} res - The response object.
 */
exports.redeemPoints = asyncErrorHandler(async (req, res) => {
  const { userId, pointsToUse, totalAmount } = req.body;

  // Validate required fields
  const validationError = validateRequiredFields(req.body, [
    'userId',
    'pointsToUse',
    'totalAmount',
  ]);
  if (validationError) return error(res, 400, validationError);

  // Validate userId format
  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  // Validate numeric values
  if (pointsToUse < 0 || totalAmount <= 0) {
    return error(res, 400, 'Points or total amount is invalid.');
  }

  // Fetch credit points for user (no bookingId)
  const credit = await CreditPoint.findOne({ userId });
  if (!credit || credit.points < pointsToUse) {
    return error(res, 400, 'Insufficient credit points.');
  }

  // Calculate points value and remaining amount
  const pointsValueRate = 1;
  const pointsValue = pointsToUse * pointsValueRate;
  const remainingCash = totalAmount - pointsValue;

  if (remainingCash < 0) {
    return error(res, 400, 'Points exceed total amount.');
  }

  // Deduct redeemed points
  credit.points -= pointsToUse;
  await credit.save();

  // Success response
  success(res, 200, 'Redemption successful', {
    redeemedPoints: pointsToUse,
    remainingCreditPoints: credit.points,
    cashToPay: remainingCash,
  });
});
