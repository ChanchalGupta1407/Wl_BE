const Booking = require("../models/booking");
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { checkRole, isValidObjectId } = require('../utils/validationHelpers');

exports.getTodayBookingTimer = asyncErrorHandler(async (req, res) => {
  const { userId, role } = req.user;

  if (!checkRole(role, ["professional"])) {
    return error(res, 403, "Access denied. Only professionals allowed.");
  }
  
  if (!isValidObjectId(userId)) {
    return error(res, 400, 'Invalid User ID.');
  }

  //combining date and time
  const today = new Date();
  const startOfDay = new Date(today.setHours(0, 0, 0, 0));
  const endOfDay = new Date(today.setHours(23, 59, 59, 999));

  const allBookings = await Booking.find({ userId }).sort({ createdAt: -1 });

  const todaysBookings = allBookings
    .map((b) => {
      const [hours, minutes] = b.booking_start_time.split(":").map(Number);
      const startDate = new Date(b.booking_start_date);
      startDate.setHours(hours, minutes, 0, 0);

      return {
        ...b._doc,
        booking_start_time_full: startDate,
      };
    })
    .filter(
      (b) =>
        b.booking_start_time_full >= startOfDay &&
        b.booking_start_time_full <= endOfDay
    );

    if(todaysBookings.length === 0){
      return success(res, 200, "No Booking Today", {
          startOfDay,
          endOfDay,
          bookings : []
      });
    }

  const booking = todaysBookings[0];

  //start 30 min before actual booking time
  const triggerTime = new Date(
    booking.booking_start_time_full.getTime() - 30 * 60000
  );

  success(res, 200, "Today's booking found", {
    bookingId : booking._id,
    bookingName: booking.booking_name,
    bookingStartTime: booking.booking_start_time_full,
    timerShouldStartAt: triggerTime,
  });
});
