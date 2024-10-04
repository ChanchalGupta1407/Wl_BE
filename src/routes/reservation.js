const express = require("express");
const router = express.Router();
const { createReservation, getReservations, getReservationById, filterReservationsByVisitingDate } = require("../controllers/reservation.js");
const { updateReservation, deleteReservations }  = require("../controllers/reservation.js")

router.post("/reservations", createReservation);
router.get("/reservations", getReservations);
router.get("/reservations/:id", getReservationById);
router.patch("/reservations/:id", updateReservation);
router.delete("/reservations/:id", deleteReservations);
router.get("/reservations/filter", filterReservationsByVisitingDate);

module.exports = router;