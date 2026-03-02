const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { checkRole } = require('../utils/validationHelpers');

exports.getTodayBookingTimer = asyncErrorHandler(async (req, res) => {
  const { userId, role } = req.user;

  if (!checkRole(role, ['professional'])) {
    return error(res, 403, 'Access denied. Only professionals allowed.');
  }

  const today = new Date();
  const startOfDay = new Date(today.setHours(0, 0, 0, 0));
  const endOfDay = new Date(today.setHours(23, 59, 59, 999));

  // Query directly using starts_at — no manual date+time reassembly
  const todaysBookings = await Booking.find({
    userId,
    starts_at: { $gte: startOfDay, $lte: endOfDay },
  }).sort({ starts_at: 1 });

  if (todaysBookings.length === 0) {
    return success(res, 200, 'No Booking Today', {
      startOfDay,
      endOfDay,
      bookings: [],
    });
  }

  const booking = todaysBookings[0];

  // Start 30 min before actual booking time
  const triggerTime = new Date(booking.starts_at.getTime() - 30 * 60000);

  success(res, 200, "Today's booking found", {
    bookingId: booking._id,
    bookingName: booking.booking_name,
    bookingStartTime: booking.starts_at,
    timerShouldStartAt: triggerTime,
  });
});
