const express = require('express');
const { getBookingByUser, getBookings, addBooking, getBookingsByType,getBookingById, deleteBooking, filterBookings, updateBookingStatus, cancelBooking } = require('../controllers/booking');

const Booking = require('../models/booking');

const router = express.Router();
const auth = require('../middlewares/auth');

router.use(auth);

//for validating user access
const validateUserAccess = async (req, res, next) => {
  const { userId } = req.params;

  if (req.user.role === 'user' || req.user.role === 'professional') {
    if (String(userId) !== String(req.user.user_id)) {
      return res.status(403).json({
        success: false,
        message: "Access denied to other user's data"
      });
    }
  }

  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({
      user_id: userId,
      entity_id: req.user.user_id
    });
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
  const { bookingId } = req.params; 

  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({ _id: bookingId, entity_id: req.user.user_id });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Entity can only view bookings made for itself"
      });
    }
  }

  if (req.user.role === 'professional') {
    const booking = await Booking.findOne({ _id: bookingId, user_id: req.user.user_id });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Professional can only view their own bookings"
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
router.get("/filter", filterBookings);
router.get("/user/:userId", validateUserAccess, getBookingByUser);
router.get("/bookings/:userId", validateUserAccess, getBookingsByType);
router.get("/", getBookings); 
router.post("/create_booking", restrictEntities, addBooking);
router.get("/:bookingId", validateBookingAccess, getBookingById); 
router.delete("/:bookingId", restrictEntities, deleteBooking);
router.put("/cancel/:bookingId", restrictEntities, cancelBooking);
router.put("/update_booking/:bookingId", restrictEntities, updateBookingStatus);
module.exports = router;