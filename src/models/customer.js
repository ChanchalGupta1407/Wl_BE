const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema({
    name: {
        type: String,
        trim: true
    },
    image: {
        type: String,
        trim: true
    },
    phone_no: {
        type: String,
        trim: true
    },
    visiting_date: {
        type: Date
    }
});
const Customer = mongoose.model('Customer', customerSchema);
module.exports = Customer;