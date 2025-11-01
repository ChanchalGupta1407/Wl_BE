const express = require('express');
const {
  getBookingByUser,
  getBookings,
  addBooking,
  getBookingsByType,
  getBookingById,
  filterBookings,
  cancelBooking,
  getAllBookings,
  updateBookingStatus,
  deleteBooking,
} = require('../controllers/booking');

const { validateUserId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');

const Booking = require('../models/booking');

const router = express.Router();

//for validating user access
const validateUserAccess = async (req, res, next) => {
  const { userId } = req.params;

  const reqUserId = String(req.user.user_id);
  if (['user', 'professional'].includes(req.user.role)) {
    if (userId && reqUserId !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied to other user's data",
      });
    }
  }
  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({
      user_id: userId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Entity can only view bookings made for itself',
      });
    }
  }

  next();
};

const validateBookingAccess = async (req, res, next) => {
  const { bookingId } = req.params;

  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({
      _id: bookingId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Entity can only view bookings made for itself',
      });
    }
  }

  if (req.user.role === 'professional') {
    const booking = await Booking.findOne({
      _id: bookingId,
      user_id: req.user.user_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Professional can only view their own bookings',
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
      message: 'Entities can only view bookings, not modify them',
    });
  }
  next();
};
router.get('/users/:userId/all', validateUserId('userId'), validateUserAccess, getBookingByUser);
router.get('/users/:userId/type', validateUserId('userId'), validateUserAccess, getBookingsByType);
router
  .route('/bookings')
  .post(restrictEntities, validateRequiredFields([
    'user_id',
    'entity_id',
    'booking_type',
    'booking_name',
    'booking_start_date',
    'booking_end_date',
    'booking_start_time',
    'booking_end_time',
    'table_no',
    'no_of_guests',
    'booking_purpose',
    'paid_amount',
  ]), addBooking)
  .get(filterBookings);

router.get('/:bookingId', validateBookingAccess, getBookingById);
router.put('/cancel/:bookingId', restrictEntities, cancelBooking);
module.exports = router;
