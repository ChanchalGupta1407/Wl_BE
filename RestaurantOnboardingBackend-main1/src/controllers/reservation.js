const Reservation  = require("../models/reservation");


exports.createReservation = async (req, res) => {
    try {
        const { restaurant_id, customer_id, table_id, reservation_date, visiting_date, seats_requested, duration } = req.body;

        // Ensure that the body is correctly passed
        if (!restaurant_id || !table_id || !customer_id) {
            return res.status(400).json({ error: "Missing required fields" });
        }

        const reservation = new Reservation({
            restaurant_id,
            table_id,
            customer_id,
            reservation_date,
            visiting_date,
            seats_requested,
            duration
            
        });

        await reservation.save();
        res.status(201).json(reservation);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
}

exports.getReservations = async (req, res) => {
    try {
        const reservations = await Reservation.find();
        res.status(200).json(reservations);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.getReservationById = async (req, res) => {
    try {
        const reservation = await Reservation.findById(req.params.id);
        if (!reservation) return res.status(404).json({ error: "Reservation not found" });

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
            return res.status(404).json({ status: 404, message: "Reservation not found" });
        }

        if (status) updatedReservation.status = status;
        if (seats_requested) updatedReservation.seats_requested = seats_requested;

        if (duration) updatedReservation.duration = duration;
        

        await updatedReservation.save();

        res.status(200).json({
            status: 200,
            message: "Reservation successfully updated",
            body: updatedReservation
        });
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
};

exports.deleteReservations = async (req, res) => {
    try {
        const { reservationId } = req.params;

        const deletedReservation = await Reservation.findByIdAndDelete(reservationId);

        if (!deletedReservation) {
            return res.status(404).json({ message: "Reservation not found" });
        }

        res.status(200).json({
            message: "Reservation deleted successfully",
            reservation: deletedReservation
        });
    } catch (error) {
        console.error("Error deleting reservation:", error);
        res.status(500).json({ message: "Server error", error });
    }
}