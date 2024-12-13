const Razorpay = require('razorpay');

var instance = new Razorpay({
    key_id: 'YOUR_KEY_ID',
    key_secret: 'YOUR_kEY_SECRET'
})

var options = {
    amount:  50000, // amount in the smallest currency unit
    currency: 'INR',
    receipt: 'order_reciept_11'
};

instance.orders.create(options, function(err, order) {
    console.log(order);
})