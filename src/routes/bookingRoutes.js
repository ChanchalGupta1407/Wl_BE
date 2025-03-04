const express = require('express');
const { getBookingByUser, getBookings, addBooking, getPrevBookings, getUpcomingBookings, updateBookingStatus, acceptBooking, getBookingById, deleteBooking } = require('../controllers/bookingController');
const router = express.Router();

router.get("/user/:userId", getBookingByUser);
router.get("/", getBookings);
router.get("/:booking_id", getBookingById);
router.post("/create_booking", addBooking);
router.get("/previous_bookings/:userId", getPrevBookings);
router.get("/upcoming_bookings/:userId", getUpcomingBookings);
// router.patch("/update_booking_status/:bookingId", updateBookingStatus);
router.delete("/:bookingId", deleteBooking);


module.exports = router;