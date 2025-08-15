const express = require('express');
const { getBookingByUser, getBookings, addBooking, getPrevBookings, getUpcomingBookings, getBookingById, deleteBooking } = require('../controllers/booking');
<<<<<<< HEAD
const Booking = require('../models/booking');
=======
>>>>>>> e9c2a69ecbde811e2fda990ee88a3fdb7eb2396f
const router = express.Router();
const auth = require('../middlewares/auth');

router.use(auth);

//for validating user access
const validateUserAccess = async (req, res, next) => {
  const { userId } = req.params;

  if (req.user.role === 'user') {
    if (userId !== req.user.user_id) {
      return res.status(403).json({ 
        success: false, 
        message: "Access denied to other user's data" 
      });
    }
  } 
  
  if (req.user.role === 'entity') {
    // Check if this booking is for this entity
    const booking = await Booking.findOne({ user_id: userId, entity_id: req.user.user_id });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Entity can only view bookings made for itself"
      });
    }
  }

  next();
};

<<<<<<< HEAD
const validateBookingAccess = async (req, res, next) => {
  const { booking_id } = req.params;

  if (req.user.role === 'entity') {
    // Check if this specific booking is for this entity
    const booking = await Booking.findOne({ _id: booking_id, entity_id: req.user.user_id });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Entity can only view bookings made for itself"
      });
    }
  }

  next();
};

=======
>>>>>>> e9c2a69ecbde811e2fda990ee88a3fdb7eb2396f
// Restricting entities from creating or modifying bookings
const restrictEntities = (req, res, next) => {
  if (req.user?.role === 'entity') {
    return res.status(403).json({
      success: false,
      message: "Entities can only view bookings, not modify them"
    });
  }
  next();
};


<<<<<<< HEAD
// add the filter route for entities
router.get("/filter", async (req, res) => {
  try {
    const { visiting_date, fromTime, toTime, status } = req.query;
    const user = req.user;

    if (!['entity', 'entity_manager'].includes(user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    let filter = { entity_id: user.entity_id };

    if (visiting_date) {
      filter.booking_date = visiting_date;
    }

    if (fromTime && toTime) {
      filter.$and = [
        { booking_start_time: { $lt: toTime } },
        { booking_end_time: { $gt: fromTime } }
      ];
    }

    if (status) filter.booking_status = status;

    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .sort({ booking_date: -1, booking_start_time: -1 });

    res.status(200).json({
      success: true,
      message: bookings.length > 0 ? "Filtered bookings fetched successfully" : "No bookings found matching the criteria",
      data: bookings,
      count: bookings.length
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
});

module.exports = router;
router.get("/user/:userId", validateUserAccess, getBookingByUser);
router.get("/previous_bookings/:userId", validateUserAccess, getPrevBookings);
router.get("/upcoming_bookings/:userId", validateUserAccess, getUpcomingBookings);
router.get("/", getBookings);
=======
router.get("/user/:userId", validateUserAccess, getBookingByUser);
router.get("/previous_bookings/:userId", validateUserAccess, getPrevBookings);
router.get("/upcoming_bookings/:userId", validateUserAccess, getUpcomingBookings);
router.get("/:booking_id", validateUserAccess, getBookingById);
router.get("/", getBookings);

// router.patch("/update_booking_status/:bookingId", updateBookingStatus);
router.post("/create_booking", restrictEntities, addBooking);
router.delete("/:bookingId", restrictEntities, deleteBooking);
>>>>>>> e9c2a69ecbde811e2fda990ee88a3fdb7eb2396f

router.post("/create_booking", restrictEntities, addBooking);
router.get("/:booking_id", validateBookingAccess, getBookingById);
router.delete("/:bookingId", restrictEntities, deleteBooking);

module.exports = router;