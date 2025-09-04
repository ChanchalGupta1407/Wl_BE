const { Accepted } = require("../constants");
const mongoose = require('mongoose');
const { createBookingNotification, notifyBookingStatusChange } = require("../helper/notification-helper");
const Booking = require("../models/booking");
const Entity = require("../models/entity");
const User = require("../models/user");
const dotenv = require('dotenv');
dotenv.config();

exports.addBooking = async function (req, res) {
  try {
    const user = req.user; 

    // PROFESSIONAL ROLE ONLY 
    if (!user || user.role !== "professional") {
      return res.status(403).json({
        success: false,
        msg: "Only professionals are allowed to create bookings"
      });
    }

    const {
      user_id,
      entity_id,
      booking_type,
      booking_name,
      booking_start_date,
      booking_end_date,
      booking_start_time,
      booking_end_time,
      table_no,
      no_of_guests,
      booking_purpose
    } = req.body;

    // Basic required fields
    const missing = [];
    if (!user_id) missing.push("user_id");
    if (!entity_id) missing.push("entity_id");
    if (!booking_type) missing.push("booking_type");
    if (!booking_name) missing.push("booking_name");
    if (!booking_start_date) missing.push("booking_start_date");
    if (!booking_end_date) missing.push("booking_end_date");
    if (!booking_start_time) missing.push("booking_start_time");
    if (!booking_end_time) missing.push("booking_end_time");
    if (!table_no || (Array.isArray(table_no) && table_no.length === 0)) missing.push("table_no");
    if (!no_of_guests) missing.push("no_of_guests");
    if (!booking_purpose) missing.push("booking_purpose");

    if (missing.length > 0) {
      return res
        .status(400)
        .json({ success: false, msg: `Missing required fields: ${missing.join(", ")}` });
    }

    // Validate booking_type
    if (!["Weekly", "Daily"].includes(booking_type)) {
      return res
        .status(400)
        .json({ success: false, msg: "booking_type must be Weekly or Daily" });
    }

    // Find entity and enforce Individual booking policy
    const entity = await Entity.findById(entity_id);
    if (!entity)
      return res.status(404).json({ success: false, msg: "Entity not found" });

    if (booking_name === "Individual" && !entity.allowIndividualBooking) {
      return res.status(400).json({
        success: false,
        msg: "This cafe/restaurant does not allow individual bookings",
      });
    }

    // Parse dates (accept YYYY-MM-DD)
    const startDate = new Date(booking_start_date);
    const endDate = new Date(booking_end_date);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      return res
        .status(400)
        .json({ success: false, msg: "Invalid date format. Use YYYY-MM-DD." });
    }

    const dateOnly = (d) =>
      new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const start = dateOnly(startDate);
    const end = dateOnly(endDate);

    if (end < start) {
      return res.status(400).json({
        success: false,
        msg: "booking_end_date must be on or after booking_start_date",
      });
    }

    const diffDays = Math.round((end - start) / (24 * 60 * 60 * 1000)) + 1;
    if (booking_type === "Weekly" && diffDays !== 7) {
      return res
        .status(400)
        .json({ success: false, msg: "Weekly booking must be exactly 7 days" });
    }
    if (booking_type === "Daily" && diffDays >= 7) {
      return res
        .status(400)
        .json({ success: false, msg: "Daily booking must be less than 7 days" });
    }

    // Validate times HH:MM
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(booking_start_time) || !timeRegex.test(booking_end_time)) {
      return res.status(400).json({
        success: false,
        msg: "Invalid time format. Use HH:MM (24h).",
      });
    }
    const parseTime = (t) => {
      const [hh, mm] = t.split(":").map(Number);
      return hh * 60 + mm;
    };
    if (parseTime(booking_end_time) <= parseTime(booking_start_time)) {
      return res.status(400).json({
        success: false,
        msg: "booking_end_time must be after booking_start_time",
      });
    }

    // All validations passed - create booking
    const newBooking = new Booking({
      user_id,
      entity_id,
      booking_type,
      booking_name,
      booking_start_date: start,
      booking_end_date: end,
      booking_start_time,
      booking_end_time,
      table_no,
      no_of_guests,
      booking_purpose,
      booking_status: "ACCEPTED",
    });

    await newBooking.save();

    // Notify owner
    const entityOwner = await Entity.findById(entity_id)
      .select("owner")
      .populate("owner");
    if (entityOwner && entityOwner.owner) {
      await createBookingNotification(
        newBooking.user_id,
        entityOwner.owner._id,
        newBooking._id
      );
    }

    return res.status(201).json({
      success: true,
      msg: "Booking created successfully",
      data: newBooking,
    });
  } catch (err) {
    console.error("addBooking error:", err);
    return res
      .status(500)
      .json({ success: false, msg: "Server Error", error: err.message });
  }
};

exports.getBookings = async function (req, res) {
  try {
    const { status, limit = 10, page = 1 } = req.query;
    let filter = {};

    //entity_manager can see bookings for their entity
    if (['entity', 'entity_manager'].includes(req.user.role)) {
      filter.entity_id = req.user.entity_id; 
    } 
    // proffesional can see only their own bookings
    else if (req.user.role === 'professional') {
      filter.user_id = req.user.user_id;
    }
    // For regular users, show only their own bookings
    else if (req.user.role === 'user') {
      filter.user_id = req.user.user_id;
    } 
    else {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    if (status) filter.booking_status = status;

    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .limit(parseInt(limit))
      .skip((page - 1) * limit)
      .sort({ booking_start_date: -1, booking_start_time: -1 });

    const totalBookings = await Booking.countDocuments(filter);

    res.status(200).json({
      success: true,
      message: "Fetched bookings",
      data: bookings,
      totalPages: Math.ceil(totalBookings / limit),
      currentPage: parseInt(page),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
};
exports.getBookingById = async function (req, res) {
    try {
        const bookingId = req.params.bookingId;
        if (!mongoose.Types.ObjectId.isValid(bookingId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking ID format"
            });
        }

        const booking = await Booking.findById(bookingId)
            .populate('user_id', 'name email contact_no')
            .populate('entity_id', 'name address');

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found"
            });
        }

        res.status(200).json({
            success: true,
            body: booking
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        });
    }
};

exports.getBookingByUser = async function (req, res) {
  try {
    const { userId } = req.params;
    let filter = { user_id: userId };

    if (req.user.role === 'user' || req.user.role === 'professional') {
      if (req.user.user_id !== userId) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
    } else if (['entity', 'entity_manager'].includes(req.user.role)) {
      filter.entity_id = req.user.entity_id; 
    } else {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    const userBookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
     .sort({ booking_start_date: 1, booking_start_time: 1 });

    res.status(200).json({
      success: true,
      msg: "User's bookings fetched",
      data: userBookings,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
};

// exports.getPrevBookings = async function (req, res) {
//   try {
//     const { userId } = req.params;
//     const { limit = 10, page = 1 } = req.query;
 
//     const currentDate = new Date();
//     const today = new Date(Date.UTC(
//       currentDate.getUTCFullYear(),
//       currentDate.getUTCMonth(),
//       currentDate.getUTCDate()
//     ));
 
//     let filter = { booking_start_date: { $lt: today } };
 
//     if (req.user.role === 'user' || req.user.role === 'professional') {
//       if (String(userId) !== String(req.user.user_id)) {
//         return res.status(403).json({ success: false, message: "Access denied" });
//       }
//       filter.user_id = req.user.user_id;
//     } else if (req.user.role === 'entity' || req.user.role === 'entity_manager') {
//       filter.entity_id = req.user.entity_id;
//     }
 
//     const prevBookings = await Booking.find(filter)
//       .populate('user_id', 'name email contact_no')
//       .populate('entity_id', 'name address')
//       .limit(parseInt(limit))
//       .skip((page - 1) * limit)
//       .sort({ booking_start_date: -1, booking_start_time: -1 });
 
//     const totalPrevBookings = await Booking.countDocuments(filter);
 
//     res.status(200).json({
//       success: true,
//       message: prevBookings.length ? "Fetched previous bookings" : "No record found",
//       data: prevBookings,
//       totalPages: Math.ceil(totalPrevBookings / limit),
//       currentPage: parseInt(page),
//     });
//   } catch (error) {
//     res.status(500).json({ success: false, message: "Server Error", error: error.message });
//   }
// };

// exports.getUpcomingBookings = async function (req, res) {
//   try {
//     const { userId } = req.params;
//     const { limit = 10, page = 1 } = req.query;
 
//     const currentDate = new Date();
//     const today = new Date(Date.UTC(
//       currentDate.getUTCFullYear(),
//       currentDate.getUTCMonth(),
//       currentDate.getUTCDate()
//     ));
 
//     let filter = { booking_start_date: { $gte: today } };
 
//     if (req.user.role === 'user' || req.user.role === 'professional') {
//       if (String(userId) !== String(req.user.user_id)) {
//         return res.status(403).json({ success: false, message: "Access denied" });
//       }
//       filter.user_id = req.user.user_id;
//     } else if (req.user.role === 'entity' || req.user.role === 'entity_manager') {
//       filter.entity_id = req.user.entity_id;
//     }
 
//     const upcomingBookings = await Booking.find(filter)
//       .populate('user_id', 'name email contact_no')
//       .populate('entity_id', 'name address')
//       .limit(parseInt(limit))
//       .skip((page - 1) * limit)
//       .sort({ booking_start_date: 1, booking_start_time: 1 });
 
//     const totalUpcomingBookings = await Booking.countDocuments(filter);
 
//     res.status(200).json({
//       success: true,
//       message: upcomingBookings.length ? "Fetched upcoming bookings" : "No record found",
//       data: upcomingBookings,
//       totalPages: Math.ceil(totalUpcomingBookings / limit),
//       currentPage: parseInt(page),
//     });
//   } catch (err) {
//     res.status(500).json({ success: false, message: "Server Error", error: err.message });
//   }
// };


exports.getBookingsByType = async function (req, res) {
  try {
    const { userId } = req.params;
    const { type = "upcoming", limit = 10, page = 1 } = req.query;

    const currentDate = new Date();
    const today = new Date(Date.UTC(
      currentDate.getUTCFullYear(),
      currentDate.getUTCMonth(),
      currentDate.getUTCDate()
    ));

    let filter = {};

    // Type filter
    if (type === "previous") {
      // fully ended before today
      filter.booking_end_date = { $lt: today };
    } else if (type === "upcoming") {
      // starting today or later
      filter.booking_start_date = { $gte: today };
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid type. Use 'previous' or 'upcoming'."
      });
    }

    // Role-based access
    if (req.user.role === 'user' || req.user.role === 'professional') {
      if (String(userId) !== String(req.user.user_id)) {
        return res.status(403).json({ success: false, message: "Access denied" });
      }
      filter.user_id = req.user.user_id;
    } else if (req.user.role === 'entity' || req.user.role === 'entity_manager') {
      filter.entity_id = req.user.entity_id;
    }

    // Sorting
    const sortOption = type === "previous"
      ? { booking_start_date: -1, booking_start_time: -1 } // latest past first
      : { booking_start_date: 1, booking_start_time: 1 };  // earliest upcoming first

    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .limit(parseInt(limit))
      .skip((page - 1) * limit)
      .sort(sortOption);

    const totalBookings = await Booking.countDocuments(filter);

    res.status(200).json({
      success: true,
      message: bookings.length
        ? `Fetched ${type} bookings`
        : "No record found",
      data: bookings,
      totalPages: Math.ceil(totalBookings / limit),
      currentPage: parseInt(page),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
};

exports.filterBookings = async (req, res) => {
  try {
    const {
      booking_start_date,
      booking_end_date,
      fromTime,
      toTime,
      status
    } = req.query;
    const user = req.user;
    if (!['entity', 'entity_manager'].includes(user?.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    let filter = { entity_id: user.entity_id };
    if (booking_start_date || booking_end_date) {
      const filterStartDate = booking_start_date ? new Date(booking_start_date) : null;
      const filterEndDate = booking_end_date ? new Date(booking_end_date) : null;
      if (filterStartDate && filterEndDate && filterStartDate > filterEndDate) {
        return res.status(400).json({
          success: false,
          message: "Start date cannot be after end date"
        });
      }
      const dateFilter = {};

      if (filterStartDate && filterEndDate) {
        const filterEndOfDay = new Date(filterEndDate);
        filterEndOfDay.setHours(23, 59, 59, 999);
        dateFilter.$and = [
          { booking_start_date: { $lte: filterEndOfDay } },   
          { booking_end_date: { $gte: filterStartDate } }      
        ];
      } else if (filterStartDate) {

        dateFilter.booking_end_date = { $gte: filterStartDate };
      } else if (filterEndDate) {
        const filterEndOfDay = new Date(filterEndDate);
        filterEndOfDay.setHours(23, 59, 59, 999);
        dateFilter.booking_start_date = { $lte: filterEndOfDay };
      }
      filter = { ...filter, ...dateFilter };
    }
    if (fromTime && toTime) {
      if (fromTime === toTime) {
  
        filter.$or = [
          { booking_start_time: fromTime },
          { booking_end_time: toTime }
        ];
      } else {
        // overlapping time slots
        if (!filter.$and) filter.$and = [];
        filter.$and.push(
          { booking_start_time: { $lt: toTime } },
          { booking_end_time: { $gt: fromTime } }
        );
      }
    }
    if (status) {
      filter.booking_status = status;
    }
    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .sort({ booking_start_date: -1, booking_start_time: -1 });


    res.status(200).json({
      success: true,
      message:
        bookings.length > 0
          ? "Filtered bookings fetched successfully"
          : "No bookings found",
      data: bookings,
      count: bookings.length
    });

  } catch (error) {
    console.error("Filtering Error:", error);
    res.status(500).json({
      success: false,
      message: "Server Error",
      error: error.message
    });
  }
};
exports.updateBookingStatus = async function (req, res) {
    try {
        const { bookingId } = req.params;
        const { status } = req.body;

        const updatedBooking = await Booking.findByIdAndUpdate(bookingId, { booking_status: status }, { new: true });

        if (!updatedBooking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found"
            });
        }

        await updatedBooking.populate('entity_id');

        await notifyBookingStatusChange(updatedBooking.user_id, updatedBooking.entity_id._id, updatedBooking._id, status);

        res.status(200).json({ 
            success: true,
            message: `Booking ${status === Accepted ? 'Accepted' : 'Rejected'}`,
            booking: updatedBooking 
        });
    } catch (error) {
        res.status(500).json({ 
            success: false,
            message: error.message,
        });
    }
};

exports.deleteBooking = async function (req, res) {
    try {
        const { bookingId } = req.params;

        const deletedBooking = await Booking.findByIdAndDelete(bookingId);

        if (!deletedBooking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Booking deleted successfully",
            booking: deletedBooking
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        });
    }
}
