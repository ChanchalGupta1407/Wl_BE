const crypto = require('crypto');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const Razorpay = require('razorpay');

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// Create a Razorpay order
const createOrder = async (amount, currency = 'INR') => {
  const options = {
    amount: amount * 100, // Razorpay expects amount in paise
    currency,
    receipt: `order_${Date.now()}`,
    payment_capture: 1, // Auto capture payment
  };

  try {
    const response = await razorpay.orders.create(options);
    return response;
  } catch (error) {
    console.error('Error creating Razorpay order:', error);
    throw error;
  }
};

// Verify payment signature
const verifyPayment = (razorpayOrderId, razorpayPaymentId, razorpaySignature) => {
  const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
  hmac.update(razorpayOrderId + '|' + razorpayPaymentId);
  const generatedSignature = hmac.digest('hex');
  return generatedSignature === razorpaySignature;
};

// Create a payment transaction
const createTransaction = async (transactionData) => {
  try {
    const transaction = new PaymentTransaction(transactionData);
    await transaction.save();
    return transaction;
  } catch (error) {
    console.error('Error creating payment transaction:', error);
    throw error;
  }
};

// Get transaction history for a user
exports.getTransactionHistory = async (req, res) => {
  try {
    const { userId } = req.user;
    const { page = 1, limit = 10 } = req.query;

    const transactions = await PaymentTransaction.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .populate('bookingId', 'bookingNumber')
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
    res.status(500).json({ success: false, message: 'Error fetching transaction history' });
  }
};

// Verify payment and update transaction status
exports.verifyPayment = async (req, res) => {
  try {
    const { orderId, paymentId, signature, bookingId } = req.body;

    // Verify payment signature
    const isValidSignature = verifyPayment(orderId, paymentId, signature);

    if (!isValidSignature) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
    }

    // Get payment details from Razorpay
    const payment = await razorpay.payments.fetch(paymentId);

    // Update transaction status
    const transaction = await PaymentTransaction.findOneAndUpdate(
      { orderId, paymentId },
      {
        status: payment.status === 'captured' ? 'completed' : 'failed',
        razorpaySignature: signature,
      },
      { new: true },
    );

    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    // Update booking status if payment is successful
    if (payment.status === 'captured' && bookingId) {
      await Booking.findByIdAndUpdate(bookingId, {
        paymentStatus: 'paid',
        paymentId: paymentId,
        status: 'confirmed',
      });
    }

    res.json({
      success: true,
      message: 'Payment verified successfully',
      transaction,
    });
  } catch (error) {
    console.error('Error verifying payment:', error);
    res.status(500).json({ success: false, message: 'Error verifying payment' });
  }
};

// Create a payment order
exports.createPaymentBooking = async (req, res) => {
  try {
    const { amount, currency = 'INR', bookingId, workspace, bookingType, durationType } = req.body;

    if (!amount || !bookingId) {
      return res
        .status(400)
        .json({ success: false, message: 'Amount and booking ID are required' });
    }

    // Create Razorpay order
    const order = await createOrder(amount, currency);

    // Create transaction record
    const transaction = await createTransaction({
      bookingId,
      orderId: order.id,
      paymentId: '', // Will be updated after payment
      amount,
      currency,
      status: 'pending',
      workspace,
      bookingType,
      durationType,
      user: req.user.userId,
    });

    res.json({
      success: true,
      order,
      transactionId: transaction._id,
    });
  } catch (error) {
    console.error('Error creating payment order:', error);
    res.status(500).json({ success: false, message: 'Error creating payment order' });
  }
};

// Refund a payment
exports.processRefund = async (req, res) => {
  try {
    const { paymentId, amount, reason = 'Refund' } = req.body;

    if (!paymentId || !amount) {
      return res
        .status(400)
        .json({ success: false, message: 'Payment ID and amount are required' });
    }

    // Process refund with Razorpay
    const refund = await razorpay.payments.refund(paymentId, {
      amount: amount * 100, // Convert to paise
      speed: 'normal',
      notes: {
        reason: reason,
        requested_by: req.user.userId,
      },
    });

    // Update transaction status
    await PaymentTransaction.findOneAndUpdate(
      { paymentId },
      {
        status: 'refunded',
        refundId: refund.id,
        refundAmount: amount,
        refundAt: new Date(),
      },
    );

    res.json({
      success: true,
      message: 'Refund processed successfully',
      refund,
    });
  } catch (error) {
    console.error('Error processing refund:', error);
    res.status(500).json({ success: false, message: 'Error processing refund' });
  }
};
