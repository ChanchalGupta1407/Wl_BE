const express = require('express');
const { getBookingByUser, getBookings, addBooking, getPrevBookings, getUpcomingBookings, getBookingById, deleteBooking, filterBookings } = require('../controllers/booking');

const Booking = require('../models/booking');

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

module.exports = router;
router.get("/filter", filterBookings);
router.get("/user/:userId", validateUserAccess, getBookingByUser);
router.get("/previous_bookings/:userId", validateUserAccess, getPrevBookings);
router.get("/upcoming_bookings/:userId", validateUserAccess, getUpcomingBookings);
router.get("/", getBookings);


router.post("/create_booking", restrictEntities, addBooking);
router.get("/:booking_id", validateBookingAccess, getBookingById);
router.delete("/:bookingId", restrictEntities, deleteBooking);

module.exports = router;