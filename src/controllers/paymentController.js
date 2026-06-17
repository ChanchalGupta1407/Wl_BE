const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
const PromoCode = require('../models/promoCodes');
const razorpayService = require('../services/razorpayService');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { sendEmail } = require('../helper/emailService');
const User = require('../models/user');
const Entity = require('../models/entity');
const { createBookingNotification } = require('../helper/notificationHelper');
const { formatTimeIST, formatDateIST } = require('../utils/dateFormatters');
const { calculateFinalBookingPrice, calculatePointsEarned } = require('../services/pricingService');
const ActiveSubscription = require('../models/activeSubscription');
const logger = require('../utils/logger');

// Create payment order (first step)
exports.createPaymentOrder = asyncErrorHandler(async (req, res) => {
  try {
    const {
      amount, // This is the payableAmount from frontend
      originalAmount, // This is the baseAmount from frontend
      currency = 'INR',
      workspace,
      bookingType,
      durationType,
      bookingData: rawData, // Include all booking details
      pointsToRedeem = 0, // Add points redemption here
    } = req.body;

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${req.user?.user_id || 'unknown'} | Details: Initiating payment order for amount ${req.body.amount} ${currency}`,
    );

    // Get user ID from the authenticated request
    const userId = req.user?.user_id;
    if (!userId) {
      logger.error('Authentication error - User ID not found in request: %O', req.user);
      return res.status(401).json({
        success: false,
        message: 'User not authenticated. Please log in again.',
      });
    }

    // Parse booking data
    const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

    // --- Validate Table Availability Before Payment ---
    if (bookingData && bookingData.starts_at && bookingData.ends_at && bookingData.entity_id && bookingData.table_no) {
      const startsAt = new Date(bookingData.starts_at);
      const endsAt = new Date(bookingData.ends_at);
      let tableNos = [];
      
      if (Array.isArray(bookingData.table_no)) {
        tableNos = bookingData.table_no.map((id) => new mongoose.Types.ObjectId(id));
      } else {
        tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
      }

      if (tableNos.length > 0) {
        const conflictingBooking = await Booking.findOne({
          entity_id: bookingData.entity_id,
          booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
          table_no: { $in: tableNos },
          starts_at: { $lt: endsAt },
          ends_at: { $gt: startsAt },
        });

        if (conflictingBooking) {
          logger.warn(`[TRANSACTION] createPaymentOrder | User: ${userId} | Status: Blocked | Details: Table already booked`);
          return res.status(409).json({
            success: false,
            message: 'This table is already booked for the selected date and time. Please choose another table or time.',
          });
        }
      }
    }

    // Calculate redeemPointsValue based on originalAmount and pointsToRedeem
    const redeemPointsValue = Math.min(pointsToRedeem, originalAmount); // Can't discount more than original amount
    const finalAmount = amount; // The amount received from frontend is already the final payable amount

    let order;
    let transactionStatus = 'pending';

    if (finalAmount > 0) {
      order = await razorpayService.createRazorpayOrder(finalAmount, currency);
    } else {
      // If finalAmount is 0, bypass Razorpay and simulate a successful order
      order = {
        id: `order_free_${Date.now()}`,
        amount: 0,
        currency: currency,
        status: 'captured',
      };
      transactionStatus = 'completed'; // Mark as completed if no payment is needed
    }

    // Create pending transaction record with both amounts
    const transaction = await PaymentTransaction.create({
      orderId: order.id,
      amount: originalAmount, // Store original booking amount
      finalAmount: finalAmount, // Store amount after points (payableAmount)
      currency,
      status: transactionStatus,
      workspace,
      bookingType,
      durationType,
      user: userId,
      type: 'booking', // Explicitly set type to booking
      pointsRedeemed: pointsToRedeem, // Store intended points redemption
      redeemPointsValueInINR: redeemPointsValue, // Store calculated discount
      bookingData: bookingData, // Store for recovery cron
    });

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${userId} | Status: Success | Details: Order created with ID ${order.id}`,
    );

    res.json({
      success: true,
      order,
      transactionId: transaction._id,
      finalAmount, // Return final amount to frontend
      redeemPointsValueInINR: redeemPointsValue, // Return points discount to frontend
    });
  } catch (error) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: ${error.message}`,
    );
    logger.error('Error creating payment order: %O', error);
    res.status(500).json({
      success: false,
      message: 'Error creating payment order',
    });
  }
});

// ✅ Verify payment & create booking (Step 2)
exports.verifyPaymentAndCreateBooking = asyncErrorHandler(async (req, res) => {
  const { orderId, paymentId, signature, transactionId } = req.body;

  // 1. Validate payment signature outside of transaction
  const isFreeBooking = paymentId === 'CREDIT_ONLY' || paymentId === 'PROMO_FREE';
  if (orderId && paymentId && signature && !isFreeBooking) {
    const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid)
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
  }

  const { finalizeBookingTransaction } = require('../services/bookingFinalizationService');
  
  const result = await finalizeBookingTransaction(transactionId, {
    orderId,
    paymentId,
    signature,
    isFreeBooking,
  });

  if (result.success) {
    return res.json({
      success: true,
      message: result.isDuplicate
        ? 'Booking already exists!'
        : 'Payment successful and booking created!',
      booking: result.booking,
      transaction: result.transaction,
    });
  } else {
    // If it failed, let's mark it as payment_captured_booking_failed for recovery
    try {
      if (transactionId && paymentId && !isFreeBooking) {
        const transaction = await PaymentTransaction.findById(transactionId);
        if (transaction && transaction.status === 'pending' && !transaction.bookingId) {
          // Verify with Razorpay that payment was actually captured
          const payment = await razorpayService.fetchPayment(paymentId).catch(() => null);
          if (payment && payment.status === 'captured') {
            transaction.status = 'payment_captured_booking_failed';
            transaction.paymentId = paymentId;
            await transaction.save();
            logger.error(
              '[CRITICAL] Payment %s captured but booking failed. Transaction %s marked for recovery.',
              paymentId,
              transactionId,
            );
          }
        }
      }
    } catch (recoveryMarkErr) {
      logger.error('Failed to mark transaction for recovery: %O', recoveryMarkErr);
    }

    return res.status(400).json({
      success: false,
      message: result.reason || 'Booking creation failed',
      code: 'BOOKING_CONFLICT_OR_PAYMENT_ERROR',
    });
  }
});

// Get transaction history
exports.getTransactionHistory = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { page = 1, limit = 10 } = req.query;

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    const mongoose = require('mongoose');

    const transactions = await PaymentTransaction.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(userId) } },
      {
        $unionWith: {
          coll: 'wallettransactions',
          pipeline: [
            { $match: { professionalId: new mongoose.Types.ObjectId(userId) } },
            { 
              $addFields: { 
                user: '$professionalId', 
                isWalletTransaction: true,
                amount: { $divide: ['$amount', 100] } 
              } 
            }
          ]
        }
      },
      { $sort: { createdAt: -1 } },
      { $skip: (pageNum - 1) * limitNum },
      { $limit: limitNum },
      {
        $lookup: {
          from: 'bookings',
          localField: 'bookingId',
          foreignField: '_id',
          as: 'bookingId'
        }
      },
      { $unwind: { path: '$bookingId', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'entities',
          localField: 'entityId',
          foreignField: '_id',
          as: 'entityId'
        }
      },
      { $unwind: { path: '$entityId', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'users',
          localField: 'user',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          'user.password': 0,
          'user.tokens': 0,
          'user.__v': 0,
          'user.createdAt': 0,
          'user.updatedAt': 0
        }
      }
    ]);

    // To get the total count for pagination, we need to count both collections
    const WalletTransaction = require('../models/walletTransaction');
    const countPayment = await PaymentTransaction.countDocuments({ user: userId });
    const countWallet = await WalletTransaction.countDocuments({ professionalId: userId });
    const count = countPayment + countWallet;

    res.json({
      success: true,
      data: transactions,
      totalPages: Math.ceil(count / limitNum),
      currentPage: pageNum,
    });
  } catch (error) {
    logger.error('Error fetching transaction history: %O', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching transaction history',
    });
  }
};
