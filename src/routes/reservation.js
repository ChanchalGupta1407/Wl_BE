const express = require("express");
const router = express.Router();
const { createReservation, getReservations, getReservationById, filterByDateForRestaurant } = require("../controllers/reservation.js");
const { updateReservation, deleteReservations }  = require("../controllers/reservation.js")
const auth = require("../middlewares/auth.js");

router.post("/reservations", createReservation);
router.get("/reservations", getReservations);
router.get("/restaurant/reservations/filter", auth, filterByDateForRestaurant);
router.get("/reservations/:id", getReservationById);
router.patch("/reservations/:id", updateReservation);
router.delete("/reservations/:id", deleteReservations);


module.exports = router;