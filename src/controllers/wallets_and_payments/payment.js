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

    const redirectUrl = 'https://workleisure.in/payment_success';
  
    if (!process.env.RAZORPAY_TEST_KEY_SECRET) {
        return res.status(500).json({
            success: false,
            message: 'Razorpay API secret not configured',
        });
    }

    const body = `${razorpay_order_id}|${razorpay_payment_id}`;

    const expectedSignature = crypto
        .createHmac("sha256", process.env.RAZORPAY_TEST_KEY_SECRET)
        .update(body.toString())
        .digest('hex')

    const isAuthentic = expectedSignature === razorpay_signature;

    if(isAuthentic){
        // Db call
        try {
            const payment = await Payment.create({
                razorpay_order_id,
                razorpay_payment_id,
                razorpay_signature
            });
            payment.save();

            return res.status(200).json({
                success: true,
                message: "Payment verified successfully",
                payment_id: razorpay_payment_id,
                redirectUrl: `${redirectUrl}/payment_success?reference=${razorpay_payment_id}`
            });
        } catch (error) {
            return res.status(500).json({
                success: false,
                message: 'Database error',
                error: error.message
            });
        }
    } else {
        res.status(400).json({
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