const Booking = require("../models/booking");
const Entity = require("../models/restaurant");

exports.createBooking = async (req, res) => {
  try {
    const {
      entity,
      customer,
      table,
      booking_date,
      visiting_date,
      seats_requested,
      duration,
      fromTime,
      toTime
    } = req.body;
    if (!entity || !table || !customer) {
      return res
        .status(404)
        .json({ error: "Entity, table, or customer not found" });
    }
    const booking = new Booking({
      entity,
      table,
      customer,
      booking_date,
      visiting_date,
      seats_requested,
      duration,
      fromTime,
      toTime
    });
    const savedBooking = await booking.save();
    const reservedEntity = await Entity.findById(entity);
    if(!reservedEntity){
      return res.status(404).json({ error: 'Entity not found'});
    }
    reservedEntity.bookings.push(savedBooking._id);
    await reservedEntity.save();
    
    res.status(200).json({
      success: true,
      msg: "fetched booking",
      data: booking,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      msg: "server error",
      error: err.message,
    });
  }
};

exports.getBookings = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const totalDocuments = await Booking.countDocuments();
    const bookings = await Booking.find()
      .populate("entity")
      .populate("customer")
      .populate("table")
      .skip(skip)
      .limit(limit);
    const totalPages = Math.ceil(totalDocuments / limit);
    res.status(200).json({
      success: true,
      msg: "fetched all bookings",
      data: bookings,
      totalDocuments,
      totalPages,
      currentPage: page,
      bookingsPerPage: limit,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      msg: "server error",
      error: err.message,
    });
  }
};

exports.getBookingById = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate("entity")
      .populate("customer")
      .populate("table");
    if (!booking)
      return res.status(404).json({ error: "Booking not found" });

    res.status(200).json(booking);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, seats_requested, duration } = req.body;
    const updatedBooking = await Booking.findByIdAndUpdate(
      id,
      { status, seats_requested, duration },
      { new: true }
    );
    if (!updatedBooking) {
      return res
        .status(404)
        .json({ status: 404, message: "Booking not found" });
    }
    if (status) updatedBooking.status = status;
    if (seats_requested) updatedBooking.seats_requested = seats_requested;
    if (duration) updatedBooking.duration = duration;
    await updatedBooking.save();
    res.status(200).json({
      status: 200,
      message: "Booking successfully updated",
      body: updatedBooking,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteBookings = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const deletedBooking = await Booking.findByIdAndDelete(
      bookingId
    );
    if (!deletedBooking) {
      return res.status(404).json({ message: "Booking not found" });
    }
    res.status(200).json({
      message: "Booking deleted successfully",
      booking: deletedBooking,
    });
  } catch (error) {
    console.error("Error deleting booking:", error);
    res.status(500).json({ message: "Server error", error });
  }
};

exports.filterByDateForEntity = async (req, res) => {
  try {
    const entityId = req.user.entity_id;
    const { fromDate, toDate, visiting_date, fromTime, toTime, status, page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;
    const filter = { entity: entityId };
    if (fromDate && toDate) {     // Filter by date range and status
      const from = new Date(fromDate);
      from.setUTCHours(0, 0, 0, 0); 
      const to = new Date(toDate);
      to.setUTCHours(23, 59, 59, 999); 
      filter.visiting_date = { $gte: from, $lte: to };
      if (status && ["PENDING", "ACCEPTED", "REJECTED"].includes(status.toUpperCase())) {
        filter.status = status.toUpperCase();
      }
    }
    if (visiting_date) {      // Filter by visiting_date and time range
      const startOfDay = new Date(visiting_date);
      startOfDay.setUTCHours(0, 0, 0, 0); 
      const endOfDay = new Date(visiting_date);
      endOfDay.setUTCHours(23, 59, 59, 999);
      filter.visiting_date = { $gte: startOfDay, $lte: endOfDay };
      if (fromTime && toTime) {
        filter.$and = [
          { fromTime: { $gte: fromTime } }, 
          { toTime: { $lte: toTime } }      
        ];
      }
    }
    const totalBookings = await Booking.countDocuments(filter);
    const bookings = await Booking.find(filter)
      .populate("entity")
      .populate("table")
      .populate("customer")
      .limit(limitNum)
      .skip(skip);
    const totalPages = Math.ceil(totalBookings / limitNum);
    res.status(200).json({
      success: true,
      msg: "Filtered bookings fetched successfully",
      data: bookings,
      pagination: {
        totalBookings,
        totalPages,
        currentPage: pageNum,
        limit: limitNum,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      msg: "Server error",
      error: error.message,
    });
  }
};
