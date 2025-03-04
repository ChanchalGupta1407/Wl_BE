const { Accepted } = require("../constants");
const { createBookingNotification, notifyBookingStatusChange } = require("../helper/notification-helper");
const Booking = require("../models/booking");
const Restaurant = require("../models/restaurant");
const User = require("../models/User");
dotenv = require('dotenv');
dotenv.config();

exports.addBooking = async function (req, res) {

    try {
        const { user_id, entity_id, booking_type, booking_date,  booking_start_time, booking_end_time, table_no, no_of_guests, booking_purpose } = req.body;


        const newBooking = new Booking({
            user_id,
            entity_id,
            booking_type,
            booking_date,
            booking_start_time,
            booking_end_time,
            // duration,     // removed
            table_no,
            no_of_guests,
            booking_purpose
        });

        await newBooking.save();

        const entityOwner = await Restaurant.findById(entity_id).select('owner').populate('owner');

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

        if (status) {
            filter.booking_status = status;
        }

        const bookings = await Booking.find(filter)
            .populate('user_id', 'name email')
            .populate('entity_id', 'name address')
            .limit(parseInt(limit))
            .skip((page - 1) * limit);

        const totalBookings = await Booking.countDocuments(filter);

        res.status(200).json({
            success: true,
            message: "Fetched all Bookings.",
            data: bookings,
            totalPages: Math.ceil(totalBookings / limit),
            currentPage: page
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        });
    }
};

exports.getBookingById = async function (req, res) {
    try {
        const booking_id = req.params.booking_id;
        console.log(booking_id);
        const booking = await Booking.findById(booking_id)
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
        })
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        })
    }
};

exports.getBookingByUser = async function (req, res) {
    try {
        const { userId } = req.params;

        const userBookings = await Booking.findOne({ user_id: userId })
            .populate('user_id', 'name email contact_no')
            .populate('entity_id', 'name address');

            console.log(userBookings);

        if (userBookings.length === 0) {
            return res.status(400).json({ msg: 'No booking Found.' });
        }

        res.status(200).json({
            success: true,
            msg: "User's booking fetched",
            data: userBookings
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        })
    }
};

exports.getPrevBookings = async function (req, res) {
    try {
        const { userId } = req.params;
        const { limit = 10, page = 1 } = req.query;

        const currentDate = new Date().toISOString().split('T')[0];

        console.log(currentDate);

        const prevBookings = await Booking.find({
            user_id: userId,
            booking_date: { $lt: currentDate }
        })
        .populate('user_id', 'name email contact_no')
        .populate('entity_id', 'name address')
        .limit(parseInt(limit))
        .skip((page - 1) * limit);

        const totalPrevBookings = await Booking.countDocuments({
            user_id: userId,
            booking_date: { $lt: currentDate }
        });

        if (prevBookings.length === 0) {
            return res.status(200).json({
                success: true,
                message: "No record found",
                data: prevBookings,
            });
        } else {
            return res.status(200).json({
                success: true,
                message: "Fetched all the previous bookings",
                data: prevBookings,
                totalPages: Math.ceil(totalPrevBookings / limit),
                currentPage: page
            });
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: error.message
        });
    }
};

exports.getUpcomingBookings = async function (req, res) {
    try {
        const { userId } = req.params;
        const { limit = 10, page = 1 } = req.query;

        const currentDate = new Date().toISOString().split('T')[0];

        const upcomingBookings = await Booking.find({
            user_id: userId,
            booking_date: { $gt: currentDate }
        })
        .populate('user_id', 'name email contact_no')
        .populate('entity_id', 'name address')
        .limit(parseInt(limit))
        .skip((page - 1) * limit);

        const totalUpcomingBookings = await Booking.countDocuments({
            user_id: userId,
            booking_date: { $gt: currentDate }
        });

        if (upcomingBookings.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No upcoming bookings found',
                data: upcomingBookings
            });
        }

        res.status(200).json({
            success: true,
            message: "Fetched Upcoming Booking",
            data: upcomingBookings,
            totalPages: Math.ceil(totalUpcomingBookings / limit),
            currentPage: page
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: "Server Error",
            error: err.message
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