const instance = require("./app");
const crypto = require('crypto');
const Payment = require('../../models/payment');


exports.checkout = async(req, res) => {
    try {
        const options = {
            amount: Number(req.body.amount*100  ),
            currency: 'INR'
        };

        const order = await instance.orders.create(options);
        console.log(order);
        
        res.status(200).json({
            success: true,
            order
        })
    } catch (error) {
        console.error('Error creating order:', error.message);
        res.status(500).json({
            sucess: false,
            error: error.message
        })
    }
}

exports.paymentVerification = async(req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    const whitelist = [
        'http://localhost:5173',
        'https://frontend.workleisure.in/',
        'https://workleisure.in',
        'http://localhost:3000', 
        'https://restaurant-be.workleisure.in/',    
    ];

    const referer = req.headers.referer || whitelist[0];
    const redirectUrl = whitelist.find(url => referer.startsWith(url)) || whitelist[1];
  

    const body = razorpay_order_id + '|' + razorpay_payment_id;

    const expectedSignature = crypto
        .createHmac("sha256", process.env.RAZORPAY_API_SECRET)
        .update(body.toString())
        .digest('hex')

    const isAuthentic = expectedSignature === razorpay_signature;

    if(isAuthentic){
        // Db call
        await Payment.create({
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        })
        
        res.redirect(
            `${redirectUrl}/paymentsuccess?reference=${razorpay_payment_id}`
        );

        res.status(201).json({
            success: true,
            message: 'Payment verified successfully',
        })
    } else {
        res.status(403).json({
            success: false,
            message: "Invalid signature"
        })
    }
}

exports.getKey = async (req, res) => {
    try {
        res.status(200).json({
            success: true,
            key: process.env.RAZORPAY_TEST_KEY_ID
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        })
    }
}