const crypto = require('crypto');
const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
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
      amount, // This is the payableAmount from frontend
      originalAmount, // This is the baseAmount from frontend
      currency = 'INR',
      workspace,
      bookingType,
      durationType,
      bookingData: rawData, // Include all booking details
      pointsToRedeem = 0 // Add points redemption here
    } = req.body;

    // Get user ID from the authenticated request
    const userId = req.user?.user_id;
    if (!userId) {
      console.error('Authentication error - User ID not found in request:', req.user);
      return res.status(401).json({
        success: false,
        message: 'User not authenticated. Please log in again.',
      });
    }

    // Parse booking data
    const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

    // Calculate redeemPointsValue based on originalAmount and pointsToRedeem
    const redeemPointsValue = Math.min(pointsToRedeem, originalAmount); // Can't discount more than original amount
    const finalAmount = amount; // The amount received from frontend is already the final payable amount

    let order;
    let transactionStatus = 'pending';

    if (finalAmount > 0) {
      order = await createOrder(finalAmount, currency);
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
      pointsRedeemed: pointsToRedeem, // Store intended points redemption
      redeemPointsValueInINR: redeemPointsValue, // Store calculated discount
    });

    res.json({
      success: true,
      order,
      transactionId: transaction._id,
      finalAmount, // Return final amount to frontend
redeemPointsValueInINR: redeemPointsValue, // Return points discount to frontend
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
const redeemPoints = async (userId, pointsToRedeem, bookingId, session) => {
  if (!pointsToRedeem || pointsToRedeem <= 0) return 0;

  // Get user's available credits (FIFO - oldest first)
  const credits = await CreditPoint.find({
    userId,
    $expr: { $gt: [{ $subtract: ['$points', '$redeemedPoints'] }, 0] },
  })
    .sort({ createdAt: 1 })
    .session(session);

  if (credits.length === 0) {
    throw new Error('No credit points available for redemption');
  }
  let remainingPoints = pointsToRedeem;
  let totalRedeemed = 0;

  // Process redemption from available credits
  for (const credit of credits) {
    if (remainingPoints <= 0) break;

    const availablePoints = credit.points - (credit.redeemedPoints || 0);
    const pointsToDeduct = Math.min(availablePoints, remainingPoints);

    // Update the credit entry
    credit.redeemedPoints = (credit.redeemedPoints || 0) + pointsToDeduct;
    credit.redemptions.push({
      bookingId: bookingId,
      points: pointsToDeduct,
      amount: pointsToDeduct,
      redeemedAt: new Date()
    });

    await credit.save({ session });
    totalRedeemed += pointsToDeduct;
    remainingPoints -= pointsToDeduct;
  }

  if (remainingPoints > 0) {
    throw new Error(
      `Insufficient points. You only have ${pointsToRedeem - remainingPoints} points available.`
    );
  }
  // Create a negative credit entry to track the redemption transaction
  await CreditPoint.create([{
    userId: userId,
    bookingId: bookingId,
    amount: 0,
    points: -totalRedeemed, // Negative to indicate redemption
    redeemedPoints: totalRedeemed,
  }], { session });

  return totalRedeemed;
};

// ✅ Verify payment & create booking (Step 2)
exports.verifyPaymentAndCreateBooking = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async (session) => {
      const { orderId, paymentId, signature, transactionId, bookingData: rawData } = req.body;
      const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

      // Find pending transaction first to get finalAmount
      const transaction = await PaymentTransaction.findById(transactionId);
      if (!transaction) throw new Error('Transaction not found');

      const userId = transaction.user;
      const pointsToRedeem = bookingData?.pointsToRedeem || transaction.pointsRedeemed || 0;
      const redeemPointsValue = transaction.redeemPointsValueInINR || 0;
      const originalAmount = transaction.amount;
      const finalAmount = transaction.finalAmount ?? Math.max(0, originalAmount - redeemPointsValue);

      // Ensure table_no is an array of ObjectIds
      let tableNos = [];
      if (bookingData.table_no) {
        if (typeof bookingData.table_no === 'string') {
          // Attempt to parse string like "['A1']" or "["id1", "id2"]"
          try {
            const parsedTableNos = JSON.parse(bookingData.table_no.replace(/'/g, '"'));
            if (Array.isArray(parsedTableNos)) {
              tableNos = parsedTableNos.map(id => new mongoose.Types.ObjectId(id));
            }
          } catch (parseError) {
            // If parsing fails, treat as a single table_no (name) and query the Table model
            const table = await Table.findOne({ table_no: bookingData.table_no });
            if (table) {
              tableNos = [table._id];
            } else {
              throw new Error(`Table with number ${bookingData.table_no} not found.`);
            }
          }
        } else if (Array.isArray(bookingData.table_no)) {
          // If it's already an array, convert elements to ObjectId
          tableNos = bookingData.table_no.map(id => new mongoose.Types.ObjectId(id));
        } else if (mongoose.Types.ObjectId.isValid(bookingData.table_no)) {
          // If it's a single valid ObjectId string, convert it
          tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
        }
      }

      // Handle cases where finalAmount is 0 (fully covered by credits)
      if (finalAmount === 0) {
        // Skip Razorpay verification and payment fetch
        if (!transactionId || !bookingData) {
          throw new Error('Missing required fields for credit-only booking');
        }
        transaction.status = 'completed';
        transaction.paymentId = 'CREDIT_ONLY'; // Indicate no external payment ID
        transaction.razorpaySignature = 'N/A'; // Indicate no signature
        transaction.finalAmount = 0;
        await transaction.save({ session });
      } else {
        // Proceed with Razorpay verification for paid amounts
        if (!orderId || !paymentId || !signature || !transactionId || !bookingData) {
          throw new Error('Missing required payment verification fields');
        }

        // Verify Razorpay signature
        const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
        hmac.update(orderId + '|' + paymentId);
        const generatedSignature = hmac.digest('hex');
        if (generatedSignature !== signature) throw new Error('Invalid payment signature');

        // Get payment details
        const payment = await razorpay.payments.fetch(paymentId);

        // Update transaction details
        transaction.paymentId = paymentId;
        transaction.status = payment.status === 'captured' ? 'completed' : 'failed';
        transaction.razorpaySignature = signature;
        transaction.finalAmount = finalAmount;
        transaction.rawRazorpayDetails = {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
          payment_method: payment.method,
          bank: payment.bank,
          card_id: payment.card_id,
          bank_transaction_id: payment.bank_transaction_id
        };
        await transaction.save({ session });

        if (payment.status !== 'captured') throw new Error('Payment failed - status not captured');
      }

      // create booking with correct amounts
                        const bookingDoc = {
                          user_id: userId,
                          entity_id: bookingData.entity_id,
                          booking_type: bookingData.booking_type,
                          booking_name: bookingData.booking_name,
                          durationType: bookingData.durationType,
                          booking_start_date: bookingData.booking_start_date,
                          booking_end_date: bookingData.booking_end_date,
                          booking_start_time: bookingData.booking_start_time,
                          booking_end_time: bookingData.booking_end_time,
                          table_no: tableNos,
                          no_of_guests: bookingData.no_of_guests,
                          booking_purpose: bookingData.booking_purpose,
                          booking_status: 'ACCEPTED',
                          original_amount: originalAmount,
                          total_price: originalAmount, // Set total_price to originalAmount
                          payment_status: bookingData.payment_status,
                          payment_id: transaction._id,
                          transactionId: transaction._id,
                          points_redeemed: 0,
                          redeemPointsValueInINR: redeemPointsValue,
                        };
                        console.log('Final bookingDoc before Booking.create:', bookingDoc);        const [booking] = await Booking.create([bookingDoc], { session });
        // redeem points with the booking ID
        let actualPointsRedeemed = 0;
        if (pointsToRedeem > 0) {
          actualPointsRedeemed = await redeemPoints(userId, pointsToRedeem, booking._id, session);
          // Update booking with redeemed points
          booking.points_redeemed = actualPointsRedeemed;
          await booking.save({ session });
        }

        // Calculate points earned
        const pointsEarned = finalAmount > 0 ? Math.floor(finalAmount) : 0;

      if (pointsEarned > 0) {
        await CreditPoint.create([{
          userId: userId,
          bookingId: booking._id,
          amount: finalAmount, // Amount actually paid
          points: pointsEarned, // Points earned from paid amount
          redeemedPoints: 0,
          date: new Date(),
        }], { session });

        booking.points_earned = pointsEarned;
        await booking.save({ session });
      }

      // Update transaction with actual redemption & earned points
      transaction.bookingId = booking._id;
      transaction.pointsEarned = pointsEarned;
      transaction.actualPointsRedeemed = actualPointsRedeemed;
      transaction.redeemPointsValueInINR = redeemPointsValue; 
      await transaction.save({ session });

        const bookingWithDetails = await Booking.findById(booking._id).populate({
          path: 'creditPoints',
          select: 'points redeemedPoints redeemedAt date',
        });

      return {
        booking: bookingWithDetails,
        transaction: {
          paymentId: paymentId,
          amount: originalAmount,
          finalAmount: finalAmount,
          status: transaction.status,
          timestamp: transaction.createdAt,
          points: {
            redeemed: actualPointsRedeemed,
            discount: redeemPointsValue,
            earned: pointsEarned
          }
        }
      }
    });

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
