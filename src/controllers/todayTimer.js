const Booking = require("../models/booking");

exports.getTodayBookingTimer = async (req, res) => {
  try {
    const { userId, role } = req.user;

    if (role !== "professional") {
      return res
        .status(403)
        .json({
          success: false,
          message: "Access denied. Only professionals allowed.",
        });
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
        return res.json({
            success: true,
            message:"No Booking Today",
            data : {
                startOfDay,
                endOfDay,
                bookings : []
            } 
        })
      }

    const booking = todaysBookings[0];

    //start 30 min before actual booking time
    const triggerTime = new Date(
      booking.booking_start_time_full.getTime() - 30 * 60000
    );

    return res.json({
      success: true,
      message: "Today's booking found",
      data: {
        bookingId : booking._id,
        bookingName: booking.booking_name,
        bookingStartTime: booking.booking_start_time_full,
        timerShouldStartAt: triggerTime,
      },
    });
  } catch (error) {
    console.error("Error in getTodayBookingTimer:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
