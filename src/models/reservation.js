
const mongoose = require("mongoose");

const SeatSchema = new mongoose.Schema({
  seatNumber: { type: Number, required: true },
  isOccupied: { type: Boolean, default: false },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' }
});

const reservationSchema = new mongoose.Schema({
  restaurant_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Restaurant",
    required: true,
  },
  table_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Table",
    required: true,
  },
  customer_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true,
  },
  reservation_date: {
    type: Date,
    required: true,
  },
  visiting_date: {
    type: Date,
    required: true
  },
  seats_requested: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    enum: ["PENDING", "ACCEPTED", "REJECTED"],
    default: "PENDING",
  },
  duration: {
    type: Number,
    required: true
  }
}, { timestamps: true });

const CustomerSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String }
});

const Reservation = mongoose.model("Reservation", reservationSchema);
const Customer = mongoose.model('Customer', CustomerSchema);
module.exports = { Reservation, Customer };
