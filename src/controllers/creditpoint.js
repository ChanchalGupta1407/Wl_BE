const CreditPoint = require("../models/creditpoint");
const Booking = require("../models/booking");

exports.addCreditPoint = async (req, res) => {
  try {
    const { userId, booking_id, amount } = req.body;

    if (!userId || !booking_id || !amount) {
      return res.status(400).json({ success: false, msg: "userId, booking_id and amount are required" });
    }

        const points = Math.floor(amount); 
    const newCredit = new CreditPoint({
      userId,
      booking_id,
      amount,
      points
    });

    await newCredit.save();

    res.status(201).json({
      success: true,
      message: "Credit points added successfully",
      data: newCredit
    });

  } catch (error) {
    res.status(500).json({ success: false, msg: error.message });
  }
};

exports.getUserCreditPoints = async (req, res) => {
  try {
    const { userId } = req.params; 

    if (!userId) {
      return res.status(400).json({ success: false, msg: "userId is required" });
    }

    // Get all bookings of this user
    const bookings = await Booking.find({ user_id: userId })
      .select("_id booking_start_date booking_end_date booking_name booking_type total_price")
      .lean();

    if (!bookings || bookings.length === 0) {
      return res.status(404).json({ success: false, msg: "No bookings found" });
    }

    // For each booking, find matching credit points
    const results = await Promise.all(
      bookings.map(async (booking) => {
        const credits = await CreditPoint.findOne({
          userId: userId,
          booking_id: booking._id
        }).select("points amount date");

        return {
          bookingId: booking._id,
          bookingName: booking.booking_name,
          bookingType: booking.booking_type,
          bookingStartDate: booking.booking_start_date,
          bookingEndDate: booking.booking_end_date,
          bookingAmount: booking.total_price,
          creditPoints: credits ? credits.points : 0,
          creditedAmount: credits ? credits.amount : 0,
          creditedAt: credits ? credits.date : null
        };
      })
    );

    res.status(200).json({
      success: true,
      totalCreditPoints: results.reduce((sum, b) => sum + b.creditPoints, 0),
      bookings: results
    });

  } catch (error) {
    res.status(500).json({ success: false, msg: error.message });
  }
};