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
      pointsRedeemed: pointsToRedeem, // Store intended points redemption
      redeemPointsValueInINR: redeemPointsValue, // Store calculated discount
      bookingData: bookingData, // Store for recovery cron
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
});


// ✅ Verify payment & create booking (Step 2)
exports.verifyPaymentAndCreateBooking = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async (session) => {
      const { orderId, paymentId, signature, transactionId, bookingData: rawData } = req.body;
      const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

      const transaction = await PaymentTransaction.findById(transactionId);
      if (!transaction) throw new Error('Transaction not found');

      const userId = transaction.user;
      const pointsToRedeem = bookingData?.pointsToRedeem || transaction.pointsRedeemed || 0;
      const redeemPointsValue = transaction.redeemPointsValueInINR || 0;
      const originalAmount = transaction.amount;
      const finalAmount =
        transaction.finalAmount ?? Math.max(0, originalAmount - redeemPointsValue);

      let tableNos = [];
      if (bookingData.table_no) {
        if (Array.isArray(bookingData.table_no)) {
          tableNos = bookingData.table_no.map((id) => new mongoose.Types.ObjectId(id));
        } else {
          tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
        }
      }

      if (finalAmount === 0) {
        transaction.status = 'completed';
        transaction.paymentId = 'CREDIT_ONLY';
        transaction.razorpaySignature = 'N/A';
        transaction.finalAmount = 0;
        await transaction.save({ session });
      } else {
        if (!orderId || !paymentId || !signature) {
          throw new Error('Missing payment verification fields');
        }

        const isValid = razorpayService.verifyPaymentSignature(
          orderId,
          paymentId,
          signature
        );
        if (!isValid) throw new Error('Invalid payment signature');

        const payment = await razorpayService.fetchPayment(paymentId);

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
          bank_transaction_id: payment.bank_transaction_id,
        };
        await transaction.save({ session });

        if (payment.status !== 'captured') {
          throw new Error('Payment failed - status not captured');
        }
      }

      const toMinutes = (time) => {
        if (!time) return undefined;
        const [h, m] = time.split(':').map(Number);
        return h * 60 + m;
      };

      const bookingStartMinutes = toMinutes(bookingData.booking_start_time);
      const bookingEndMinutes = toMinutes(bookingData.booking_end_time);

      if (
        bookingStartMinutes === undefined ||
        bookingEndMinutes === undefined ||
        bookingEndMinutes <= bookingStartMinutes
      ) {
        throw new Error('Invalid booking time range');
      }

      const conflictingBooking = await Booking.findOne({
        entity_id: bookingData.entity_id,
        booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
        table_no: { $in: tableNos },
        booking_start_date: { $lte: new Date(bookingData.booking_end_date) },
        booking_end_date: { $gte: new Date(bookingData.booking_start_date) },
        booking_start_minutes: { $lt: bookingEndMinutes },
        booking_end_minutes: { $gt: bookingStartMinutes },
      }).session(session);

      if (conflictingBooking) {
        throw new Error(
          'This table is already booked for the selected date and time'
        );
      }

      if (conflictingBooking) {
        throw new Error(
          'This table is already booked for the selected date and time'
        );
      }

      // --- Promo Code Logic Start ---
      let appliedPromo = null;
      if (bookingData.promo_code) {
        // Find promo code
        const promoQuery = {
          code: String(bookingData.promo_code).toUpperCase().trim(),
          is_active: true,
        };

        // Check global first, then entity-specific
        appliedPromo = await PromoCode.findOne({ ...promoQuery, is_global: true }).session(session);
        if (!appliedPromo) {
          appliedPromo = await PromoCode.findOne({ ...promoQuery, entity_id: bookingData.entity_id, is_global: false }).session(session);
        }

        if (!appliedPromo) {
          throw new Error('Promo code not found or invalid');
        }

        // Validate basics
        if (!appliedPromo.apply_to_bookings) {
          throw new Error('Promo code not applicable to bookings');
        }
        if (appliedPromo.valid_until && appliedPromo.valid_until < new Date()) {
          throw new Error('Promo code expired');
        }
        if (appliedPromo.max_uses > 0 && appliedPromo.current_uses >= appliedPromo.max_uses) {
          throw new Error('Promo code usage limit reached');
        }

        // Special config checks
        if (appliedPromo.special_promo_config?.is_special) {
          // Additional checks can be added here if needed (e.g. role check), 
          // but we assume price calculation already checked most eligibility.
          // However, one_time_per_user MUST be checked here to prevent race conditions/bypass.

          if (appliedPromo.special_promo_config.one_time_per_user) {
            const hasUsed = appliedPromo.used_by_users.some(
              (u) => u.user_id.toString() === userId.toString()
            );
            if (hasUsed) {
              throw new Error('You have already used this promo code');
            }
          }
        }

        // Increment Usage
        appliedPromo.current_uses += 1;
        if (appliedPromo.special_promo_config?.one_time_per_user) {
          appliedPromo.used_by_users.push({
            user_id: userId,
            used_at: new Date(),
          });
        }
        await appliedPromo.save({ session });
      }
      // --- Promo Code Logic End ---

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
        booking_start_minutes: bookingStartMinutes,
        booking_end_minutes: bookingEndMinutes,
        table_no: tableNos,
        no_of_guests: bookingData.no_of_guests,
        booking_purpose: bookingData.booking_purpose,
        booking_status: 'CONFIRMED',
        original_amount: originalAmount,
        total_price: originalAmount,
        payment_status: bookingData.payment_status,
        payment_id: transaction._id,
        transactionId: transaction._id,
        points_redeemed: 0,
        redeemPointsValueInINR: redeemPointsValue,
        promo_code: appliedPromo ? appliedPromo.code : null,
        promo_code_id: appliedPromo ? appliedPromo._id : null,
      };

      const newBooking = new Booking(bookingDoc);
      await newBooking.save({ session });
      let actualPointsRedeemed = 0;

      if (pointsToRedeem > 0) {
        const userCreditBalanceResult = await CreditPoint.aggregate([
          { $match: { userId: new mongoose.Types.ObjectId(userId), status: 'ACTIVE' } },
          { $group: { _id: null, totalPoints: { $sum: '$points' } } },
        ]).session(session);

        const userCreditBalance =
          userCreditBalanceResult.length > 0 ? userCreditBalanceResult[0].totalPoints : 0;

        if (userCreditBalance < pointsToRedeem) {
          throw new Error('Insufficient credit points for redemption');
        }

        await CreditPoint.create(
          [{
            userId,
            points: -pointsToRedeem,
            source: 'BOOKING_DISCOUNT',
            sourceId: newBooking._id,
            onModel: 'Booking',
            remarks: `Redeemed ${pointsToRedeem} points`,
            status: 'ACTIVE',
          }],
          { session }
        );

        actualPointsRedeemed = pointsToRedeem;
        newBooking.points_redeemed = actualPointsRedeemed;
        await newBooking.save({ session });
      }

      const pointsEarned = finalAmount > 0 ? Math.floor(finalAmount) : 0;

      if (pointsEarned > 0) {
        await CreditPoint.create(
          [{
            userId,
            points: pointsEarned,
            source: 'BOOKING_PAYMENT',
            sourceId: newBooking._id,
            onModel: 'Booking',
            remarks: `Earned ${pointsEarned} points`,
            status: 'ACTIVE',
          }],
          { session }
        );

        newBooking.points_earned = pointsEarned;
        await newBooking.save({ session });
      }

      transaction.bookingId = newBooking._id;
      transaction.pointsEarned = pointsEarned;
      transaction.actualPointsRedeemed = actualPointsRedeemed;
      transaction.redeemPointsValueInINR = redeemPointsValue;
      await transaction.save({ session });

      const bookingWithDetails = await Booking.findById(newBooking._id).session(session);

      //  ADD EMAIL HERE
      try {
        const user = await User.findById(newBooking.user_id).session(session);
        const entity = await Entity.findById(newBooking.entity_id).session(session);

        const bookingTimeFormatted = new Date(
          `1970-01-01T${newBooking.booking_start_time}:00`
        ).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });

        const bookingDateFormatted = new Date(newBooking.booking_start_date)
          .toLocaleDateString('en-GB');

        await sendEmail(
          user.email,
          'Booking Confirmed ',
          'bookingCreatedConfirmation',
          {
            name: user.name,
            entityName: entity?.business_name || entity?.name || 'WorkLeisure',
            bookingTime: bookingTimeFormatted,
            bookingDate: bookingDateFormatted
          }
        );

      } catch (emailErr) {
        console.error('Booking confirmation email failed:', emailErr);
      }

      // Notify entity owner (in-app + email)
      try {
        const entityDoc = await Entity.findById(newBooking.entity_id)
          .select('owner name business_name')
          .populate('owner')
          .session(session);

        if (entityDoc?.owner) {
          const customer = await User.findById(newBooking.user_id).select('name').lean().session(session);

          const bookingDateStr = new Date(newBooking.booking_start_date)
            .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
          const bookingTimeStr = `${newBooking.booking_start_time} - ${newBooking.booking_end_time}`;

          await createBookingNotification(
            newBooking.user_id,
            entityDoc.owner._id,
            newBooking._id,
            {
              customerName: customer?.name || 'Customer',
              ownerName: entityDoc.owner.name || 'Owner',
              entityName: entityDoc.business_name || entityDoc.name || 'Workspace',
              bookingDate: bookingDateStr,
              bookingTime: bookingTimeStr,
              guests: newBooking.no_of_guests || 1,
              bookingType: newBooking.booking_type,
              amount: finalAmount,
            }
          );
        }
      } catch (ownerNotifErr) {
        console.error('Entity owner booking notification failed:', ownerNotifErr);
      }


      return {
        booking: bookingWithDetails,
        transaction: {
          amount: originalAmount,
          finalAmount,
          status: transaction.status,
          timestamp: transaction.createdAt,
        },
      };
    });

    return res.json({
      success: true,
      message: 'Payment successful and booking created!',
      ...result,
    });
  } catch (error) {
    console.error('Error in verifyPaymentAndCreateBooking:', error);

    // If payment was captured but booking creation failed, mark for recovery
    try {
      const { transactionId, paymentId } = req.body;
      if (transactionId && paymentId && paymentId !== 'CREDIT_ONLY') {
        const transaction = await PaymentTransaction.findById(transactionId);
        if (transaction && transaction.status === 'pending' && !transaction.bookingId) {
          // Verify with Razorpay that payment was actually captured
          const payment = await razorpayService.fetchPayment(paymentId).catch(() => null);
          if (payment && payment.status === 'captured') {
            transaction.status = 'payment_captured_booking_failed';
            transaction.paymentId = paymentId;
            await transaction.save();
            console.error(`[CRITICAL] Payment ${paymentId} captured but booking failed. Transaction ${transactionId} marked for recovery.`);
          }
        }
      }
    } catch (recoveryMarkErr) {
      console.error('Failed to mark transaction for recovery:', recoveryMarkErr);
    }

    return res.status(400).json({
      success: false,
      message: error.message,
      code: 'BOOKING_CONFLICT_OR_PAYMENT_ERROR',
    });
  } finally {
    await session.endSession();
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
