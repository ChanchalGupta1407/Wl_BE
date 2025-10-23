const crypto = require('crypto');
const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const razorpay = require('../../src/controllers/wallets_and_payments/app');
const asyncErrorHandler = require('../utils/asyncErrorHandler');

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
      bookingData, // Include all booking details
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
      user: userId,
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

// Helper function: Redeem points
const redeemPoints = async (userId, pointsToRedeem, session) => {
  if (!pointsToRedeem || pointsToRedeem <= 0) return 0;

  // Get user's available credits (FIFO)
  const credits = await CreditPoint.find({
    userId,
    $expr: { $gt: [{ $subtract: ['$points', '$redeemedPoints'] }, 0] },
  })
    .sort({ date: 1 })
    .session(session);

  let remainingPoints = pointsToRedeem;
  let totalRedeemed = 0;

  for (const credit of credits) {
    if (remainingPoints <= 0) break;

    const availablePoints = credit.points - (credit.redeemedPoints || 0);
    const pointsToDeduct = Math.min(availablePoints, remainingPoints);

    credit.redeemedPoints = (credit.redeemedPoints || 0) + pointsToDeduct;
    if (credit.redeemedPoints >= credit.points) {
      credit.redeemedAt = new Date();
    }

    await credit.save({ session });
    totalRedeemed += pointsToDeduct;
    remainingPoints -= pointsToDeduct;
  }

  if (remainingPoints > 0) {
    throw new Error(
      `Insufficient points. You only have ${
        pointsToRedeem - remainingPoints
      } points available.`
    );
  }

  return totalRedeemed;
};

// ✅ Verify payment & create booking (Step 2)
exports.verifyPaymentAndCreateBooking = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();
  
  try {
    const result = await session.withTransaction(async (session) => {
      const { orderId, paymentId, signature, transactionId, bookingData: rawData } = req.body;
      const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

      if (!orderId || !paymentId || !signature || !transactionId || !bookingData) {
        throw new Error('Missing required payment verification fields');
      }

      // Verify Razorpay signature
      const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
      hmac.update(orderId + '|' + paymentId);
      const generatedSignature = hmac.digest('hex');
      const isValidSignature = generatedSignature === signature;

      if (!isValidSignature) {
        throw new Error('Invalid payment signature');
      }

      // Get payment details
      const payment = await razorpay.payments.fetch(paymentId);

      // Find pending transaction
      const transaction = await PaymentTransaction.findById(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }

      // Update transaction
      transaction.paymentId = paymentId;
      transaction.status = payment.status === 'captured' ? 'completed' : 'failed';
      transaction.razorpaySignature = signature;
      await transaction.save({ session });

      if (payment.status === 'captured') {
        // Success: Create booking
        const userId = transaction.user;
        const pointsToRedeem = bookingData.pointsToRedeem || 0;
        let pointsDiscount = 0;

        // Handle redemption
        if (pointsToRedeem > 0) {
          pointsDiscount = await redeemPoints(userId, pointsToRedeem, session);
        }

        // Calculate final amount (can't be negative, minimum is 0)
        const finalAmount = Math.max(0, transaction.amount - pointsDiscount);
        // Calculate actual amount paid (can't be less than 0)
        const amountPaid = Math.max(0, transaction.amount - pointsDiscount);

        const bookingDoc = {
          ...bookingData,
          user_id: userId,
          payment_id: transaction._id,
          original_amount: transaction.amount,  // Store original amount
          total_price: finalAmount,  // Final amount after points
          status: 'confirmed',
          transactionId: transaction._id,
          points_redeemed: pointsToRedeem,
          points_discount: pointsDiscount,
        };
        // Create booking
        const [booking] = await Booking.create([bookingDoc], { session });

        // Calculate points based on the original amount before any discounts
        const pointsEarned = transaction.amount > 0 ? Math.floor(transaction.amount) : 0;
        if (pointsEarned > 0) {
          try {
            const creditPointData = {
              userId: userId,
              booking_id: booking._id,
              amount: finalAmount,
              points: pointsEarned,
              redeemedPoints: 0,
              date: new Date(),
            };
            const createdCredit = await CreditPoint.create([creditPointData], { session });
            // Update booking with points earned
            booking.points_earned = pointsEarned;
            await booking.save({ session });
          
          // Verify the credit point was created
          const verifiedCredit = await CreditPoint.findOne({ booking_id: booking._id }).session(session);
          if (!verifiedCredit) {
            throw new Error('Credit point creation failed verification');
          }
        } catch (error) {
          console.error('Error creating credit point:', error);
          throw error;
        }
      } else {
      }
      // Update transaction
      transaction.bookingId = booking._id;
      transaction.pointsRedeemed = pointsToRedeem;
      transaction.pointsDiscount = pointsDiscount;
      transaction.pointsEarned = pointsEarned;
      await transaction.save({ session });

      const bookingWithDetails = await Booking.findById(booking._id).populate({
        path: 'creditPoints',
        select: 'points redeemedPoints redeemedAt date',
      });

      // Calculate the actual amount paid (original amount - points used, but not less than 0)
      const actualAmountPaid = Math.max(0, transaction.amount - Math.min(pointsDiscount, transaction.amount));
      
      return {
        booking: bookingWithDetails,
        transaction: {
          paymentId: paymentId,
          amount: transaction.amount,  // Original amount before any discounts
          finalAmount: actualAmountPaid,  // Actual amount paid after points
          status: transaction.status,
          timestamp: transaction.createdAt,
          points: {
            redeemed: pointsToRedeem,
            discount: pointsDiscount,
            earned: pointsEarned
          }
        }
      };
    } else {
      throw new Error('Payment failed - status not captured');
    }
  });

  // the transaction was successful
  if (result) {
    res.json({
      success: true,
      message: 'Payment successful and booking created!',
      ...result
    });
  } else {
    throw new Error('Transaction completed but no result returned');
  }
} catch (error) {
  console.error('Error in verifyPaymentAndCreateBooking:', error);
  
  let statusCode = 500;
  let errorCode = 'PAYMENT_PROCESSING_ERROR';
  let errorMessage = error.message || 'Error processing payment and booking';
  
  if (error.message.includes('Insufficient points')) {
    statusCode = 400;
    errorCode = 'INSUFFICIENT_POINTS';
  } else if (error.message.includes('Payment failed')) {
    statusCode = 400;
    errorCode = 'PAYMENT_FAILED';
  }
  
  res.status(statusCode).json({
    success: false,
    message: errorMessage,
    code: errorCode
  });
} finally {
    if (session) {
      try {
        await session.endSession();
      } catch (sessionError) {
        console.error('Error ending session:', sessionError);
      }
    }
  }
});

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
