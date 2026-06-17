const mongoose = require('mongoose');
const Booking = require('../models/booking');
const Table = require('../models/tables');
const PromoCode = require('../models/promoCodes');
const Entity = require('../models/entity');
const ActiveSubscription = require('../models/activeSubscription');
const CreditPoint = require('../models/creditpoint');
const PaymentTransaction = require('../models/paymentTransaction');
const User = require('../models/user');
const { calculateFinalBookingPrice, calculatePointsEarned } = require('./pricingService');
const logger = require('../utils/logger');
const { createBookingNotification } = require('../helper/notificationHelper');
const { formatDateIST, formatTimeIST } = require('../utils/dateFormatters');
const razorpayService = require('./razorpayService');

/**
 * Shared service to finalize a booking transaction.
 * Can be called by Controllers, Webhooks, or Cron jobs.
 * 
 * @param {String} transactionId 
 * @param {Object} options { session, orderId, paymentId, signature, payment (optional razorpay payment object), isFreeBooking }
 * @returns {Object} { success, booking, transaction, isDuplicate, reason }
 */
const finalizeBookingTransaction = async (transactionId, options = {}) => {
  const { session: passedSession, orderId, paymentId, signature, isFreeBooking, skipSignatureValidation } = options;
  let payment = options.payment;

  // 1. Verify Payment outside transaction if needed
  if (!isFreeBooking && paymentId && !payment) {
    try {
      payment = await razorpayService.fetchPayment(paymentId);
      if (payment.status !== 'captured') {
        return { success: false, reason: 'Payment failed - status not captured' };
      }
    } catch (err) {
      logger.error('Error fetching Razorpay payment: %O', err);
      return { success: false, reason: 'Could not verify payment status with payment gateway' };
    }
  }

  const session = passedSession || (await mongoose.startSession());

  try {
    const result = await session.withTransaction(async (txSession) => {
      const transaction = await PaymentTransaction.findById(transactionId).session(txSession);
      if (!transaction) throw new Error('Transaction not found');

      logger.info(
        `[TRANSACTION] Action: finalizeBookingTransaction | User: ${transaction.user} | Details: Finalizing transaction ${transactionId}`
      );

      // Idempotency check
      if (transaction.status === 'completed' && transaction.bookingId) {
        const bookingWithDetails = await Booking.findById(transaction.bookingId).session(txSession);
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

      const bookingData = transaction.bookingData || {};
      const userId = transaction.user;
      const pointsToRedeem = bookingData?.pointsToRedeem || transaction.pointsRedeemed || 0;
      const redeemPointsValue = transaction.redeemPointsValueInINR || 0;
      const originalAmount = transaction.amount;
      const finalAmount = transaction.finalAmount ?? Math.max(0, originalAmount - redeemPointsValue);

      let tableNos = [];
      if (bookingData.table_no) {
        if (Array.isArray(bookingData.table_no)) {
          tableNos = bookingData.table_no.map((id) => new mongoose.Types.ObjectId(id));
        } else {
          tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
        }
      }

      // Finalize transaction record
      if (finalAmount === 0 || isFreeBooking) {
        transaction.status = 'completed';
        transaction.paymentId = paymentId || 'CREDIT_ONLY';
        transaction.razorpaySignature = signature || 'N/A';
        transaction.finalAmount = 0;
      } else {
        if (!paymentId) throw new Error('Missing payment ID for non-free booking');
        
        transaction.paymentId = paymentId;
        transaction.status = payment?.status === 'captured' ? 'completed' : 'failed';
        transaction.razorpaySignature = signature || 'N/A';
        transaction.finalAmount = finalAmount;
        if (payment) {
            transaction.rawRazorpayDetails = {
                razorpay_order_id: orderId || transaction.orderId,
                razorpay_payment_id: paymentId,
                razorpay_signature: signature,
                payment_method: payment.method,
                bank: payment.bank,
                card_id: payment.card_id,
                bank_transaction_id: payment.bank_transaction_id,
            };
        }
      }
      await transaction.save({ session: txSession });

      // Parse dates
      const startsAt = new Date(bookingData.starts_at);
      const endsAt = new Date(bookingData.ends_at);

      if (isNaN(startsAt) || isNaN(endsAt) || endsAt <= startsAt) {
        throw new Error('Invalid booking time range');
      }

      // Lock tables
      if (tableNos.length > 0) {
        await Table.updateMany(
          { _id: { $in: tableNos } },
          { $set: { updatedAt: new Date() } },
          { session: txSession }
        );
      }

      // Check conflicts
      const conflictingBooking = await Booking.findOne({
        entity_id: bookingData.entity_id,
        booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
        table_no: { $in: tableNos },
        starts_at: { $lt: endsAt },
        ends_at: { $gt: startsAt },
      }).session(txSession);

      if (conflictingBooking) {
        throw new Error('This table is already booked for the selected date and time');
      }

      // Handle Promos
      let appliedPromo = null;
      if (bookingData.promo_code) {
        const promoQuery = { code: String(bookingData.promo_code).toUpperCase().trim(), is_active: true };
        
        appliedPromo = await PromoCode.findOne({ ...promoQuery, is_global: true }).session(txSession);
        if (!appliedPromo) {
          appliedPromo = await PromoCode.findOne({ ...promoQuery, entity_id: bookingData.entity_id, is_global: false }).session(txSession);
        }

        if (appliedPromo) {
            const isExpired = appliedPromo.valid_until && appliedPromo.valid_until < new Date();
            const isMaxedOut = appliedPromo.max_uses > 0 && appliedPromo.current_uses >= appliedPromo.max_uses;
            const isOneTimeUsed = appliedPromo.special_promo_config?.one_time_per_user &&
                appliedPromo.used_by_users.some((u) => u.user_id.toString() === userId.toString());

            if (isExpired || isMaxedOut || isOneTimeUsed || !appliedPromo.apply_to_bookings) {
                logger.warn(`[PaymentRecovery] Promo ${bookingData.promo_code} no longer valid for user ${userId}.`);
                appliedPromo = null; // Skip promo but still create booking in recovery/webhook fallback
            } else {
                appliedPromo.current_uses += 1;
                if (appliedPromo.special_promo_config?.one_time_per_user) {
                    appliedPromo.used_by_users.push({ user_id: userId, used_at: new Date() });
                }
                await appliedPromo.save({ session: txSession });
            }
        }
      }

      // Recalculate price/hours
      const entity = await Entity.findById(bookingData.entity_id).session(txSession);
      if (!entity) throw new Error('Entity not found');

      const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);
      const pricingResult = await calculateFinalBookingPrice(
        userId,
        bookingData.booking_type,
        startsAt,
        endsAt,
        durationHours,
        bookingData.no_of_guests,
        entity.weeklyAvailability,
        bookingData.promo_code,
        bookingData.entity_id
      );

      // Create Booking
      const bookingDoc = {
        user_id: userId,
        entity_id: bookingData.entity_id,
        booking_type: bookingData.booking_type,
        booking_name: bookingData.booking_name || 'Individual',
        durationType: bookingData.durationType,
        starts_at: startsAt,
        ends_at: endsAt,
        table_no: tableNos,
        no_of_guests: bookingData.no_of_guests,
        booking_purpose: bookingData.booking_purpose,
        booking_status: 'CONFIRMED',
        original_amount: originalAmount,
        total_price: originalAmount,
        payment_status: bookingData.payment_status || 'PAID',
        payment_id: transaction._id,
        transactionId: transaction._id,
        points_redeemed: 0,
        redeemPointsValueInINR: redeemPointsValue,
        promo_code: appliedPromo ? appliedPromo.code : null,
        promo_code_id: appliedPromo ? appliedPromo._id : null,
        subscription_hours_used: pricingResult.hoursToDebit || 0,
      };

      const newBooking = new Booking(bookingDoc);
      await newBooking.save({ session: txSession });

      // Update Promo reference
      if (appliedPromo && appliedPromo.special_promo_config?.one_time_per_user) {
        const lastEntry = appliedPromo.used_by_users[appliedPromo.used_by_users.length - 1];
        if (lastEntry) {
          lastEntry.booking_id = newBooking._id;
          await appliedPromo.save({ session: txSession });
        }
      }

      // Deduct Subscription Hours
      if (pricingResult.hoursToDebit > 0 && pricingResult.activeSubscription) {
        await ActiveSubscription.updateOne(
          { _id: pricingResult.activeSubscription._id },
          { $inc: { usedHours: pricingResult.hoursToDebit } },
          { session: txSession }
        );
      }

      // Deduct Points
      let actualPointsRedeemed = 0;
      if (pointsToRedeem > 0) {
        try {
          const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
          const deducted = await deductCreditPointsFIFO(userId, pointsToRedeem, newBooking._id, 'Booking', txSession);
          if (deducted > 0) {
            actualPointsRedeemed = deducted;
            newBooking.points_redeemed = actualPointsRedeemed;
            await newBooking.save({ session: txSession });
          }
        } catch (err) {
          logger.warn(`Failed to deduct points for booking ${newBooking._id}: ${err.message}`);
          // If points deduction fails, we can either abort or continue without points deduction.
          // Since the user paid a certain amount assuming points were redeemed, if we fail to deduct points, 
          // we should probably abort to avoid giving them a free discount, BUT deductCreditPointsFIFO
          // will throw if they don't have enough balance, so it will abort the transaction, which is correct.
          throw err;
        }
      }

      // Earn Points
      const pointsEarned = calculatePointsEarned(finalAmount, durationHours);
      if (pointsEarned > 0) {
        await CreditPoint.create([{
          userId,
          points: pointsEarned,
          source: 'BOOKING_PAYMENT',
          sourceId: newBooking._id,
          onModel: 'Booking',
          remarks: `Earned ${pointsEarned} points`,
          status: 'ACTIVE',
        }], { session: txSession });
        newBooking.points_earned = pointsEarned;
        await newBooking.save({ session: txSession });
      }

      // Finish linking
      transaction.bookingId = newBooking._id;
      transaction.pointsEarned = pointsEarned;
      transaction.actualPointsRedeemed = actualPointsRedeemed;
      transaction.redeemPointsValueInINR = redeemPointsValue;
      transaction.status = 'completed';
      transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
      transaction.lastRecoveryAttempt = new Date();
      await transaction.save({ session: txSession });

      // Notifications
      try {
        const entityDoc = await Entity.findById(newBooking.entity_id)
          .select('owner name business_name')
          .populate('owner')
          .session(txSession);

        if (entityDoc?.owner && !newBooking.isConfirmationSent) {
          const customer = await User.findById(newBooking.user_id).select('name').lean().session(txSession);
          await createBookingNotification(newBooking.user_id, entityDoc.owner._id, newBooking._id, {
            customerName: customer?.name || 'Customer',
            ownerName: entityDoc.owner.name || 'Owner',
            entityName: entityDoc.business_name || entityDoc.name || 'Workspace',
            bookingDate: formatDateIST(newBooking.starts_at),
            bookingTime: `${formatTimeIST(newBooking.starts_at)} - ${formatTimeIST(newBooking.ends_at)}`,
            guests: newBooking.no_of_guests || 1,
            bookingType: newBooking.booking_type,
            amount: finalAmount,
          });
          await Booking.findByIdAndUpdate(newBooking._id, { isConfirmationSent: true }).session(txSession);
        }
      } catch (notifErr) {
        logger.error('Entity owner booking notification failed: %O', notifErr);
      }

      return {
        success: true,
        isDuplicate: false,
        booking: newBooking,
        transaction: {
          amount: originalAmount,
          finalAmount,
          status: transaction.status,
          timestamp: transaction.createdAt,
        },
      };
    });

    if (!passedSession) session.endSession();
    return result;
  } catch (error) {
    if (!passedSession) {
      session.endSession();
    }
    logger.error(`[TRANSACTION] Action: finalizeBookingTransaction | Status: Error | Details: ${error.message}`);
    return { success: false, reason: error.message };
  }
};

module.exports = { finalizeBookingTransaction };
