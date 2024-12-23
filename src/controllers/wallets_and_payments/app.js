const Razorpay = require('razorpay');

const instance = new Razorpay({
    key_id: process.env.RAZORPAY_TEST_KEY_ID,
    key_secret: process.env.RAZORPAY_TEST_KEY_SECRET
})


module.exports = instance;

// var options = {
//     amount:  50000, // amount in the smallest currency unit
//     currency: 'INR',
//     receipt: 'order_reciept_11'
// };

// instance.orders.create(options, function(err, order) {
//     console.log({order: order});
// })