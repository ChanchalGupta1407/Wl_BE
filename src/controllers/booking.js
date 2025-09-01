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
        const { user_id, entity_id, booking_type, booking_name, booking_start_date, booking_end_date, booking_start_time, booking_end_time, table_no, no_of_guests, booking_purpose } = req.body;

        // Fetch entity to check if Individual booking is allowed
        const entity = await Entity.findById(entity_id);
        if (!entity) return res.status(404).json({ success: false, msg: 'Entity not found' });

        if (booking_name === 'Individual' && !entity.allowIndividualBooking) {
            return res.status(400).json({ success: false, msg: 'This cafe/restaurant does not allow individual bookings' });
        }

        const newBooking = new Booking({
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
        });

        await newBooking.save();

        const entityOwner = await Entity.findById(entity_id).select('owner').populate('owner');
        await createBookingNotification(newBooking.user_id, entityOwner.owner._id, newBooking._id);

        res.status(201).json({
            success: true,
            msg: 'Booking created successfully',
            data: newBooking
        });

    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
}

exports.getBookings = async function (req, res) {
  try {
    const { status, limit = 10, page = 1 } = req.query;
    let filter = {};

     if (req.user.role === 'user' || req.user.role === 'professional')  {
      filter.user_id = req.user.user_id;
    } else if (['entity', 'entity_manager'].includes(req.user.role)) {
      filter.entity_id = req.user.entity_id; 
    } else {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    if (status) filter.booking_status = status;

    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .limit(parseInt(limit))
      .skip((page - 1) * limit)
      .sort({ booking_date: -1, booking_start_time: -1 });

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
      .sort({ booking_date: -1, booking_start_time: -1 });

    res.status(200).json({
      success: true,
      msg: "User's bookings fetched",
      data: userBookings,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
  }
};

exports.getPrevBookings = async function (req, res) {
    try {
        const { userId } = req.params; 
        const { limit = 10, page = 1 } = req.query;
        const currentDate = new Date().toISOString().split('T')[0];
        let filter = { booking_date: { $lt: currentDate } };

          if (req.user.role === 'user' || req.user.role === 'professional') {
            if (userId !== req.user.user_id) {
                return res.status(403).json({ success: false, message: "Access denied" });
            }
            filter.user_id = userId;
        } 
        else if (req.user.role === 'entity') {
            filter.entity_id = req.user.user_id;
            delete filter.user_id;
        }

        const prevBookings = await Booking.find(filter)
            .populate('user_id', 'name email contact_no')
            .populate('entity_id', 'name address')
            .limit(parseInt(limit))
            .skip((page - 1) * limit)
            .sort({ booking_date: -1, booking_start_time: -1 });

        const totalPrevBookings = await Booking.countDocuments(filter);

        res.status(200).json({
            success: true,
            message: prevBookings.length ? "Fetched previous bookings" : "No record found",
            data: prevBookings,
            totalPages: Math.ceil(totalPrevBookings / limit),
            currentPage: parseInt(page)
        });
    } catch (error) {
        res.status(500).json({ success: false, message: "Server Error", error: error.message });
    }
}
exports.getUpcomingBookings = async function (req, res) {
    try {
        const { userId } = req.params;
        const { limit = 10, page = 1 } = req.query;
        const currentDate = new Date().toISOString().split('T')[0];
        let filter = { booking_date: { $gte: currentDate } };

          if (req.user.role === 'user' || req.user.role === 'professional') {
            if (userId !== req.user.user_id) {
                return res.status(403).json({ success: false, message: "Access denied" });
            }
            filter.user_id = userId;
        } 
        else if (req.user.role === 'entity') {
            filter.entity_id = req.user.user_id;
            // Remove userId filter for entities - they see all their upcoming bookings
            delete filter.user_id;
        }

        const upcomingBookings = await Booking.find(filter)
            .populate('user_id', 'name email contact_no')
            .populate('entity_id', 'name address')
            .limit(parseInt(limit))
            .skip((page - 1) * limit)
            .sort({ booking_date: 1, booking_start_time: 1 });

        const totalUpcomingBookings = await Booking.countDocuments(filter);

        res.status(200).json({
            success: true,
            message: upcomingBookings.length ? "Fetched upcoming bookings" : "No record found",
            data: upcomingBookings,
            totalPages: Math.ceil(totalUpcomingBookings / limit),
            currentPage: parseInt(page)
        });
    } catch (err) {
        res.status(500).json({ success: false, message: "Server Error", error: err.message });
    }
}

exports.filterBookings = async (req, res) => {
  try {
    const { visiting_date, fromTime, toTime, status, fromDate, toDate } = req.query;
    const user = req.user;

    if (!['entity', 'entity_manager'].includes(user?.role)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }

    let filter = { entity_id: user.entity_id };

    if (fromDate && toDate) {
      filter.booking_date = { 
        $gte: fromDate.split('T')[0],
        $lte: toDate.split('T')[0] 
      };
    } else if (visiting_date) {
      filter.booking_date = visiting_date;
    }

    if (fromTime && toTime) {
      if (fromTime === toTime) {
        filter.$or = [
          { booking_start_time: fromTime },
          { booking_end_time: toTime }
        ];
      } else {
        filter.$and = [
          { booking_start_time: { $lt: toTime } },
          { booking_end_time: { $gt: fromTime } }
        ];
      }
    }

    if (status) filter.booking_status = status;

    const bookings = await Booking.find(filter)
      .populate('user_id', 'name email contact_no')
      .populate('entity_id', 'name address')
      .sort({ booking_date: -1, booking_start_time: -1 });

    res.status(200).json({
      success: true,
      message: bookings.length > 0 
        ? "Filtered bookings fetched successfully" 
        : "No bookings found matching the criteria",
      data: bookings,
      count: bookings.length
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server Error", error: error.message });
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
