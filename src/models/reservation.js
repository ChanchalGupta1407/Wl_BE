const mongoose = require("mongoose");

const reservationSchema = new mongoose.Schema(
  {
    restaurant: 
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Restaurant",
        required: true,
      },
    table: 
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Table",
        required: true,
      },
    
    customer: 
      {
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
      required: true,
    },
    seats_requested: {
      type: Number,
      required: true,
    },
    reservation_status: {
      type: String,
      enum: ["PENDING", "ACCEPTED", "REJECTED"],
      default: "PENDING",
    },
    duration: {
      type: Number,
      required: true,
    },
    fromTime: {
      type: String,
      required: true
    },
    toTime: {
      type: String,
      required: true
    }
  },
  { timestamps: true }
);

const Reservation = mongoose.model("Reservation", reservationSchema);
module.exports = Reservation;
