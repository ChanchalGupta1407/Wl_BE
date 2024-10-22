const Reservation = require("../models/reservation");
const Restaurant = require("../models/restaurant");

exports.createReservation = async (req, res) => {
  try {
    const {
      restaurant,
      customer,
      table,
      reservation_date,
      visiting_date,
      seats_requested,
      duration,
      fromTime,
      toTime
    } = req.body;

    if (!restaurant || !table || !customer) {
      return res
        .status(404)
        .json({ error: "Restaurant, table, or customer not found" });
    }

    const reservation = new Reservation({
      restaurant,
      table,
      customer,
      reservation_date,
      visiting_date,
      seats_requested,
      duration,
      fromTime,
      toTime
    });

    const savedReservation = await reservation.save();
    const reservedRestaurant = await Restaurant.findById(restaurant);
    if(!reservedRestaurant){
      return res.status(404).json({ error: 'Restaurant not found'});
    }
    reservedRestaurant.reservations.push(savedReservation._id);
    await reservedRestaurant.save();
    
    res.status(200).json({
      success: true,
      msg: "fetched reservation",
      data: reservation,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      msg: "server error",
      error: err.message,
    });
  }
};

exports.getReservations = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;

    const skip = (page - 1) * limit;

    const totalDocuments = await Reservation.countDocuments();

    const reservations = await Reservation.find()
      .populate("restaurant")
      .populate("customer")
      .populate("table")
      .skip(skip)
      .limit(limit);

    const totalPages = Math.ceil(totalDocuments / limit);

    res.status(200).json({
      success: true,
      msg: "fetched all reservations",
      data: reservations,
      totalDocuments,
      totalPages,
      currentPage: page,
      reservationsPerPage: limit,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      msg: "server error",
      error: err.message,
    });
  }
};

exports.getReservationById = async (req, res) => {
  try {
    const reservation = await Reservation.findById(req.params.id)
      .populate("restaurant")
      .populate("customer")
      .populate("table");
    if (!reservation)
      return res.status(404).json({ error: "Reservation not found" });

    res.status(200).json(reservation);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.updateReservation = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, seats_requested, duration } = req.body;

    const updatedReservation = await Reservation.findByIdAndUpdate(
      id,
      { status, seats_requested, duration },
      { new: true }
    );

    if (!updatedReservation) {
      return res
        .status(404)
        .json({ status: 404, message: "Reservation not found" });
    }

    if (status) updatedReservation.status = status;
    if (seats_requested) updatedReservation.seats_requested = seats_requested;
    if (duration) updatedReservation.duration = duration;

    await updatedReservation.save();

    res.status(200).json({
      status: 200,
      message: "Reservation successfully updated",
      body: updatedReservation,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};

exports.deleteReservations = async (req, res) => {
  try {
    const { reservationId } = req.params;

    const deletedReservation = await Reservation.findByIdAndDelete(
      reservationId
    );

    if (!deletedReservation) {
      return res.status(404).json({ message: "Reservation not found" });
    }

    res.status(200).json({
      message: "Reservation deleted successfully",
      reservation: deletedReservation,
    });
  } catch (error) {
    console.error("Error deleting reservation:", error);
    res.status(500).json({ message: "Server error", error });
  }
};

exports.filterByDateForRestaurant = async (req, res) => {
  try {
    const restaurantId = req.user.restaurant_id;
    const { fromDate, toDate, visiting_date, fromTime, toTime, status, page = 1, limit = 10 } = req.query;

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;

    const filter = { restaurant: restaurantId };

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

    const totalReservations = await Reservation.countDocuments(filter);
    const reservations = await Reservation.find(filter)
      .populate("restaurant")
      .populate("table")
      .populate("customer")
      .limit(limitNum)
      .skip(skip);

    const totalPages = Math.ceil(totalReservations / limitNum);

    res.status(200).json({
      success: true,
      msg: "Filtered reservations fetched successfully",
      data: reservations,
      pagination: {
        totalReservations,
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
