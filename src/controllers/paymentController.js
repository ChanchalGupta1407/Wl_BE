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
  const { orderId, paymentId, signature, transactionId, bookingData: rawData } = req.body;

  // 1. Validate payment signature outside of transaction
  const isFreeBooking = paymentId === 'CREDIT_ONLY' || paymentId === 'PROMO_FREE';
  if (orderId && paymentId && signature && !isFreeBooking) {
    const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid)
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
  }

  // 2. Fetch payment details from Razorpay outside of transaction
  let payment = null;
  if (paymentId && !isFreeBooking) {
    try {
      payment = await razorpayService.fetchPayment(paymentId);
      if (payment.status !== 'captured') {
        return res
          .status(400)
          .json({ success: false, message: 'Payment failed - status not captured' });
      }
    } catch (err) {
      logger.error('Error fetching Razorpay payment: %O', err);
      return res
        .status(500)
        .json({ success: false, message: 'Could not verify payment status with payment gateway' });
    }
  }

  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async (session) => {
      const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

      const transaction = await PaymentTransaction.findById(transactionId);
      if (!transaction) throw new Error('Transaction not found');

      logger.info(
        `[TRANSACTION] [${new Date().toISOString()}] Action: verifyPaymentAndCreateBooking | User: ${transaction.user} | Details: Verifying payment for transaction ${transactionId}`,
      );

      // Idempotency check: Ensure the transaction hasn't already been processed
      if (transaction.status === 'completed' && transaction.bookingId) {
        const bookingWithDetails = await Booking.findById(transaction.bookingId).session(session);
        return {
          isDuplicate: true,
          booking: bookingWithDetails,
          transaction: {
            amount: transaction.amount,
            finalAmount: transaction.finalAmount,
            status: transaction.status,
            timestamp: transaction.createdAt,
          },
        };
      }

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
      }

      // Parse starts_at/ends_at from booking data
      const startsAt = new Date(bookingData.starts_at);
      const endsAt = new Date(bookingData.ends_at);

      if (isNaN(startsAt) || isNaN(endsAt) || endsAt <= startsAt) {
        throw new Error('Invalid booking time range');
      }

      // Acquire pessimistic write-lock on the relevant tables to serialize concurrent requests
      if (tableNos.length > 0) {
        await Table.updateMany(
          { _id: { $in: tableNos } },
          { $set: { updatedAt: new Date() } },
          { session },
        );
      }

      const conflictingBooking = await Booking.findOne({
        entity_id: bookingData.entity_id,
        booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
        table_no: { $in: tableNos },
        starts_at: { $lt: endsAt },
        ends_at: { $gt: startsAt },
      }).session(session);

      if (conflictingBooking) {
        throw new Error('This table is already booked for the selected date and time');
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
          appliedPromo = await PromoCode.findOne({
            ...promoQuery,
            entity_id: bookingData.entity_id,
            is_global: false,
          }).session(session);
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
              (u) => u.user_id.toString() === userId.toString(),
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

      // Fetch entity for availability to calculate effective hours
      const entity = await Entity.findById(bookingData.entity_id).session(session);
      if (!entity) throw new Error('Entity not found');

      // Calculate duration hours
      const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);

      // Re-run pricing logic to securely determine hours to debit
      const pricingResult = await calculateFinalBookingPrice(
        userId,
        bookingData.booking_type,
        startsAt,
        endsAt,
        durationHours,
        bookingData.no_of_guests,
        entity.weeklyAvailability,
        bookingData.promo_code,
        bookingData.entity_id,
      );

      const bookingDoc = {
        user_id: userId,
        entity_id: bookingData.entity_id,
        booking_type: bookingData.booking_type,
        booking_name: bookingData.booking_name,
        durationType: bookingData.durationType,
        starts_at: startsAt,
        ends_at: endsAt,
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
        subscription_hours_used: pricingResult.hoursToDebit || 0,
      };

      const newBooking = new Booking(bookingDoc);
      await newBooking.save({ session });

      // Atomically deduct subscription quota hours
      if (pricingResult.hoursToDebit > 0 && pricingResult.activeSubscription) {
        await ActiveSubscription.updateOne(
          { _id: pricingResult.activeSubscription._id },
          { $inc: { usedHours: pricingResult.hoursToDebit } },
          { session },
        );
      }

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
          [
            {
              userId,
              points: -pointsToRedeem,
              source: 'BOOKING_DISCOUNT',
              sourceId: newBooking._id,
              onModel: 'Booking',
              remarks: `Redeemed ${pointsToRedeem} points`,
              status: 'ACTIVE',
            },
          ],
          { session },
        );

        actualPointsRedeemed = pointsToRedeem;
        newBooking.points_redeemed = actualPointsRedeemed;
        await newBooking.save({ session });
      }

      // ─── Credit Reward Rules ───
      // Only real money (Razorpay) counts for credit rewards.
      // finalAmount is already the Razorpay-paid portion (subscription/credits deducted by pricingService).
      const pointsEarned = calculatePointsEarned(finalAmount, durationHours);

      if (pointsEarned > 0) {
        await CreditPoint.create(
          [
            {
              userId,
              points: pointsEarned,
              source: 'BOOKING_PAYMENT',
              sourceId: newBooking._id,
              onModel: 'Booking',
              remarks: `Earned ${pointsEarned} points`,
              status: 'ACTIVE',
            },
          ],
          { session },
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

      // Notify entity owner (in-app + email)
      try {
        const entityDoc = await Entity.findById(newBooking.entity_id)
          .select('owner name business_name')
          .populate('owner')
          .session(session);

        if (entityDoc?.owner) {
          if (!newBooking.isConfirmationSent) {
            const customer = await User.findById(newBooking.user_id)
              .select('name')
              .lean()
              .session(session);

            const bookingDateStr = formatDateIST(newBooking.starts_at);
            const bookingTimeStr = `${formatTimeIST(newBooking.starts_at)} - ${formatTimeIST(newBooking.ends_at)}`;

            await createBookingNotification(newBooking.user_id, entityDoc.owner._id, newBooking._id, {
              customerName: customer?.name || 'Customer',
              ownerName: entityDoc.owner.name || 'Owner',
              entityName: entityDoc.business_name || entityDoc.name || 'Workspace',
              bookingDate: bookingDateStr,
              bookingTime: bookingTimeStr,
              guests: newBooking.no_of_guests || 1,
              bookingType: newBooking.booking_type,
              amount: finalAmount,
            });

            // Mark as sent to prevent duplicates across controllers
            await Booking.findByIdAndUpdate(newBooking._id, { isConfirmationSent: true }).session(
              session,
            );
          } else {
            logger.info(
              `[DEBUG] Confirmation already sent for booking ${newBooking._id}. Skipping.`,
            );
          }
        }
      } catch (ownerNotifErr) {
        logger.error('Entity owner booking notification failed: %O', ownerNotifErr);
      }

      logger.info(
        `[TRANSACTION] [${new Date().toISOString()}] Action: verifyPaymentAndCreateBooking | User: ${userId} | Status: Success | Details: Booking created with ID ${newBooking._id}`,
      );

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
      message: result.isDuplicate
        ? 'Booking already exists!'
        : 'Payment successful and booking created!',
      ...result,
    });
  } catch (error) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: verifyPaymentAndCreateBooking | Status: Error | Details: ${error.message}`,
    );
    logger.error('Error in verifyPaymentAndCreateBooking: %O', error);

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
    const userId = req.user.user_id;
    const { page = 1, limit = 10 } = req.query;

    const transactions = await PaymentTransaction.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .populate('bookingId')
      .populate('user', 'name email')
      .lean();

    const count = await PaymentTransaction.countDocuments({ user: userId });

    res.json({
      success: true,
      data: transactions,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
    });
  } catch (error) {
    logger.error('Error fetching transaction history: %O', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching transaction history',
    });
  }
};
