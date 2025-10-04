const express = require("express");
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
} = require("../controllers/booking");

const Booking = require("../models/booking");

const router = express.Router();
const auth = require("../middlewares/auth");

router.use(auth);

//for validating user access
const validateUserAccess = async (req, res, next) => {
  const { userId } = req.params;

  if (req.user.role === "user" || req.user.role === "professional") {
    if (String(userId) !== String(req.user.user_id)) {
      return res.status(403).json({
        success: false,
        message: "Access denied to other user's data",
      });
    }
  }
  if (req.user.role === "entity") {
    const booking = await Booking.findOne({
      user_id: userId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Entity can only view bookings made for itself",
      });
    }
  }

  next();
};

const validateBookingAccess = async (req, res, next) => {
  const { bookingId } = req.params;

  if (req.user.role === "entity") {
    const booking = await Booking.findOne({
      _id: bookingId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Entity can only view bookings made for itself",
      });
    }
  }

  if (req.user.role === "professional") {
    const booking = await Booking.findOne({
      _id: bookingId,
      user_id: req.user.user_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: "Professional can only view their own bookings",
      });
    }
  }

  next();
};
// Restricting entities from creating or modifying bookings
const restrictEntities = (req, res, next) => {
  if (req.user?.role === "entity") {
    return res.status(403).json({
      success: false,
      message: "Entities can only view bookings, not modify them",
    });
  }
  next();
};
router.get("/filter", filterBookings);
router.get("/users/:userId/bookings/all", validateUserAccess, getBookingByUser);
router.get(
  "/users/:userId/bookings/type",
  validateUserAccess,
  getBookingsByType,
);
router.get("/admin/bookings", auth, getAllBookings); // Admin only
router.post("/create_booking", restrictEntities, addBooking);
router.get("/bookings/:bookingId", validateBookingAccess, getBookingById);
router.put("/admin/booking/status/:bookingId", auth, updateBookingStatus); // Admin only
router.delete("/admin/booking/:bookingId", auth, deleteBooking); // Admin only
router.put("/cancel/:bookingId", restrictEntities, cancelBooking);
module.exports = router;
