const Customer = require("../models/customer");

exports.getCustomer = async function (req, res) {
    try {
        const customer = await Customer.find();

        res.status(200).json({
            success: true,
            msg: 'request successfull',
            data: customer
        })
    } catch (error) {
        res.status(500).status({
            success: true,
            msg: "server error",
            error: error.message
        })
    }
};