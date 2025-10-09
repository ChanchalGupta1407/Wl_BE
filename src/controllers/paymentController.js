const crypto = require('crypto');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const razorpay = require('../../src/controllers/wallets_and_payments/app');

// Create Razorpay order
const createOrder = async (amount, currency = 'INR') => {
  try {
    const options = {
      amount: amount * 100, // Convert to paise
      currency: currency,
      receipt: `receipt_${Date.now()}`,
    };
    
    const order = await razorpay.orders.create(options);
    return order;
  } catch (error) {
    console.error('Error creating Razorpay order:', error);
    throw error;
  }
};

// Create payment order (first step)
exports.createPaymentOrder = async (req, res) => {
  try {
    const {
      amount,
      currency = 'INR',
      workspace,
      bookingType,
      durationType,
      bookingData // Include all booking details
    } = req.body;

    if (!amount) {
      return res.status(400).json({
        success: false,
        message: 'Amount is required',
      });
    }

    // Get user ID from the authenticated request
    const userId = req.user?.user_id;

    if (!userId) {
      console.error('Authentication error - User ID not found in request:', req.user);
      return res.status(401).json({
        success: false,
        message: 'User not authenticated. Please log in again.',
      });
    }

    // Create Razorpay order
    const order = await createOrder(amount, currency);

    // Create pending transaction record with booking data
    const transaction = await PaymentTransaction.create({
      orderId: order.id,
      amount,
      currency,
      status: 'pending',
      workspace,
      bookingType,
      durationType,
      user: userId
    });

    res.json({
      success: true,
      order,
      transactionId: transaction._id,
    });
  } catch (error) {
    console.error('Error creating payment order:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating payment order',
    });
  }
};

// Verify payment and create booking (second step)
exports.verifyPaymentAndCreateBooking = async (req, res) => {
  try {
    const { orderId, paymentId, signature, transactionId,bookingData: bookingDataRaw } = req.body;
    // Parse bookingData if it's a string
    const bookingData = typeof bookingDataRaw === 'string' 
    ? JSON.parse(bookingDataRaw) 
    : bookingDataRaw;

    if (!orderId || !paymentId || !signature || !transactionId || !bookingData) {
      return res.status(400).json({
        success: false,
        message: 'Missing required payment verification fields',
      });
    }

    // Verify payment signature
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(orderId + '|' + paymentId);
    const generatedSignature = hmac.digest('hex');
    const isValidSignature = generatedSignature === signature;

    if (!isValidSignature) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature',
      });
    }

    // Get payment details from RazorpaySS
    const payment = await razorpay.payments.fetch(paymentId);

    // Find the pending transaction
    const transaction = await PaymentTransaction.findById(transactionId);

    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: 'Transaction not found',
      });
    }

    // Update transaction with payment details
    transaction.paymentId = paymentId;
    transaction.status = payment.status === 'captured' ? 'completed' : 'failed';
    transaction.razorpaySignature = signature;
    await transaction.save();

    if (payment.status === 'captured') {
      // Payment successful - Create booking record with all required fields
      try {
        const bookingsData = {
          ...bookingData,
          user_id: transaction.user,
          payment_id: transaction._id,
          total_price: transaction.amount,
          status: 'confirmed',
          transactionId: transaction._id,
        };

        const booking = await Booking.create(bookingsData);

        // Update transaction with booking reference
        transaction.bookingId = booking._id;
        await transaction.save({
          $set: {
            bookingId: booking._id,
          },
        });


        return res.json({
          success: true,
          message: 'Payment successful and booking created!',
          booking: booking,
          transaction: {
            paymentId: paymentId,
            amount: transaction.amount,
            status: transaction.status,
            timestamp: transaction.createdAt,
          },
        });
      } catch (error) {
        console.error('Error verifying payment and creating booking:', error);
        res.status(500).json({
          success: false,
          message: 'Error processing payment and booking',
        });
      }
    } else {
      // Payment failed
      res.status(400).json({
        success: false,
        message: 'Payment failed',
        transaction: {
          paymentId: paymentId,
          amount: transaction.amount,
          status: transaction.status,
          timestamp: transaction.createdAt,
        },
      });
    }
  } catch (error) {
    console.error('Error verifying payment and creating booking:', error);
    res.status(500).json({
      success: false,
      message: 'Error processing payment and booking',
    });
  }
};

// Get transaction history
exports.getTransactionHistory = async (req, res) => {
  try {
    const { userId } = req.user;
    const { page = 1, limit = 10 } = req.query;

    const transactions = await PaymentTransaction.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .populate('bookingId')
      .populate('user', 'name email');

    const count = await PaymentTransaction.countDocuments({ user: userId });

    res.json({
      success: true,
      data: transactions,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
    });
  } catch (error) {
    console.error('Error fetching transaction history:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching transaction history',
    });
  }
};
