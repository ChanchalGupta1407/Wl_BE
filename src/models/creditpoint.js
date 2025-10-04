const mongoose = require("mongoose");

const creditPointSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  booking_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    required: true,
  },
  amount: { type: Number, required: true },
  points: { type: Number, required: true },
  date: { type: Date, default: Date.now },
});

module.exports = mongoose.model("creditpoint", creditPointSchema);
