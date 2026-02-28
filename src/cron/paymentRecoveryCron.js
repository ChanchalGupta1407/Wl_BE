const cron = require('node-cron');
const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
const User = require('../models/user');
const Entity = require('../models/entity');
const razorpayService = require('../services/razorpayService');
const { sendEmail } = require('../helper/emailService');

const MAX_RECOVERY_ATTEMPTS = 3;

/**
 * Attempts to create a booking from stored bookingData on a PaymentTransaction.
 * Returns { success: true, booking } or { success: false, reason }.
 */
const attemptBookingCreation = async (transaction) => {
    const bookingData = transaction.bookingData;
    if (!bookingData) {
        return { success: false, reason: 'No booking data stored on transaction' };
    }

    const userId = transaction.user;

    // Validate booking time hasn't passed
    const bookingStartDate = new Date(bookingData.booking_start_date);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (bookingStartDate < today) {
        return { success: false, reason: 'Booking date has already passed' };
    }

    // Parse time helpers
    const toMinutes = (time) => {
        if (!time) return undefined;
        const [h, m] = time.split(':').map(Number);
        return h * 60 + m;
    };

    const bookingStartMinutes = toMinutes(bookingData.booking_start_time);
    const bookingEndMinutes = toMinutes(bookingData.booking_end_time);

    if (bookingStartMinutes === undefined || bookingEndMinutes === undefined) {
        return { success: false, reason: 'Invalid booking time data' };
    }

    // If booking is today, check if start time has passed
    if (bookingStartDate.getTime() === today.getTime()) {
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        if (bookingStartMinutes <= currentMinutes) {
            return { success: false, reason: 'Booking start time has already passed' };
        }
    }

    // Parse table numbers
    let tableNos = [];
    if (bookingData.table_no) {
        if (Array.isArray(bookingData.table_no)) {
            tableNos = bookingData.table_no.map((id) => new mongoose.Types.ObjectId(id));
        } else {
            tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
        }
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        // Check for conflicting bookings
        const startDate = new Date(bookingData.booking_start_date);
        const endDate = new Date(bookingData.booking_end_date || bookingData.booking_start_date);

        const conflictingBooking = await Booking.findOne({
            entity_id: bookingData.entity_id,
            booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
            table_no: { $in: tableNos },
            booking_start_date: { $lte: endDate },
            booking_end_date: { $gte: startDate },
            booking_start_minutes: { $lt: bookingEndMinutes },
            booking_end_minutes: { $gt: bookingStartMinutes },
        }).session(session);

        if (conflictingBooking) {
            await session.abortTransaction();
            session.endSession();
            return { success: false, reason: 'Table is already booked for this time slot' };
        }

        const originalAmount = transaction.amount;
        const finalAmount = transaction.finalAmount ?? originalAmount;
        const redeemPointsValue = transaction.redeemPointsValueInINR || 0;

        const bookingDoc = {
            user_id: userId,
            entity_id: bookingData.entity_id,
            booking_type: bookingData.booking_type,
            booking_name: bookingData.booking_name || 'Individual',
            durationType: bookingData.durationType,
            booking_start_date: startDate,
            booking_end_date: endDate,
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
            payment_status: bookingData.payment_status || 'PAID',
            payment_id: transaction._id,
            transactionId: transaction._id,
            points_redeemed: 0,
            redeemPointsValueInINR: redeemPointsValue,
        };

        const newBooking = new Booking(bookingDoc);
        await newBooking.save({ session });

        // Award credit points for the payment
        const pointsEarned = finalAmount > 0 ? Math.floor(finalAmount) : 0;
        if (pointsEarned > 0) {
            await CreditPoint.create(
                [{
                    userId,
                    points: pointsEarned,
                    source: 'BOOKING_PAYMENT',
                    sourceId: newBooking._id,
                    onModel: 'Booking',
                    remarks: `Earned ${pointsEarned} points (recovered booking)`,
                    status: 'ACTIVE',
                }],
                { session }
            );
        }

        // Link booking to transaction
        transaction.bookingId = newBooking._id;
        transaction.status = 'completed';
        transaction.pointsEarned = pointsEarned;
        transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
        transaction.lastRecoveryAttempt = new Date();
        await transaction.save({ session });

        await session.commitTransaction();
        session.endSession();

        return { success: true, booking: newBooking };
    } catch (err) {
        await session.abortTransaction();
        session.endSession();
        return { success: false, reason: err.message };
    }
};

/**
 * Main recovery function:
 * 1. Find orphaned PaymentTransactions (payment captured but no booking)
 * 2. Try to create the booking
 * 3. If booking creation fails, issue a refund
 */
const runPaymentRecovery = async () => {
    console.log('[PaymentRecovery] Running payment recovery cron...');

    try {
        const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);

        // Find transactions that need recovery
        const orphanedTransactions = await PaymentTransaction.find({
            $or: [
                // Explicitly marked as captured-but-failed
                { status: 'payment_captured_booking_failed' },
                // Or still pending for >15 min with a valid paymentId (fallback detection)
                {
                    status: 'pending',
                    paymentId: { $exists: true, $ne: null, $nin: ['', 'CREDIT_ONLY'] },
                    bookingId: { $exists: false },
                    createdAt: { $lt: fifteenMinAgo },
                },
            ],
            recoveryAttempts: { $lt: MAX_RECOVERY_ATTEMPTS },
        }).limit(20); // Process max 20 per run to avoid overload

        if (orphanedTransactions.length === 0) {
            console.log('[PaymentRecovery] No orphaned transactions found.');
            return { recovered: 0, refunded: 0, skipped: 0 };
        }

        console.log(`[PaymentRecovery] Found ${orphanedTransactions.length} orphaned transactions.`);

        let recovered = 0;
        let refunded = 0;
        let skipped = 0;

        for (const transaction of orphanedTransactions) {
            try {
                // Step 1: Verify payment is actually captured on Razorpay
                let payment;
                try {
                    payment = await razorpayService.fetchPayment(transaction.paymentId);
                } catch (fetchErr) {
                    console.warn(`[PaymentRecovery] Could not fetch payment ${transaction.paymentId}: ${fetchErr.message}`);
                    transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
                    transaction.lastRecoveryAttempt = new Date();
                    await transaction.save();
                    skipped++;
                    continue;
                }

                if (payment.status !== 'captured') {
                    console.log(`[PaymentRecovery] Payment ${transaction.paymentId} status is '${payment.status}', not captured. Skipping.`);
                    // If payment failed on Razorpay side, mark transaction as failed
                    if (['failed', 'refunded'].includes(payment.status)) {
                        transaction.status = payment.status === 'refunded' ? 'refunded' : 'failed';
                        await transaction.save();
                    }
                    skipped++;
                    continue;
                }

                // Step 2: Try to create the booking
                console.log(`[PaymentRecovery] Attempting booking creation for transaction ${transaction._id}...`);
                const result = await attemptBookingCreation(transaction);

                if (result.success) {
                    console.log(`[PaymentRecovery] ✅ Booking created successfully for transaction ${transaction._id}, booking ${result.booking._id}`);
                    recovered++;

                    // Send booking confirmation email
                    try {
                        const user = await User.findById(transaction.user);
                        const entity = await Entity.findById(result.booking.entity_id);
                        if (user?.email) {
                            const bookingDateFormatted = new Date(result.booking.booking_start_date).toLocaleDateString('en-GB');
                            const bookingTimeFormatted = new Date(`1970-01-01T${result.booking.booking_start_time}:00`)
                                .toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

                            await sendEmail(
                                user.email,
                                'Booking Confirmed (Recovered)',
                                'bookingCreatedConfirmation',
                                {
                                    name: user.name,
                                    entityName: entity?.business_name || entity?.name || 'WorkLeisure',
                                    bookingTime: bookingTimeFormatted,
                                    bookingDate: bookingDateFormatted,
                                }
                            );
                        }
                    } catch (emailErr) {
                        console.error('[PaymentRecovery] Failed to send booking confirmation email:', emailErr.message);
                    }
                    continue;
                }

                // Step 3: Booking creation failed — issue refund
                console.log(`[PaymentRecovery] Booking creation failed for transaction ${transaction._id}: ${result.reason}. Issuing refund...`);

                try {
                    const refundAmountInRupees = transaction.finalAmount || transaction.amount;
                    const refund = await razorpayService.createRefund(
                        transaction.paymentId,
                        refundAmountInRupees,
                        { reason: `Auto-refund: booking creation failed - ${result.reason}` }
                    );

                    transaction.status = 'refunded';
                    transaction.refundId = refund.id;
                    transaction.refundAmount = refundAmountInRupees;
                    transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
                    transaction.lastRecoveryAttempt = new Date();
                    await transaction.save();
                    refunded++;

                    console.log(`[PaymentRecovery] 💰 Refund issued for transaction ${transaction._id}, refund ID: ${refund.id}`);

                    // Send refund notification email
                    try {
                        const user = await User.findById(transaction.user);
                        if (user?.email) {
                            await sendEmail(
                                user.email,
                                'Booking Failed - Refund Initiated',
                                'bookingCreatedConfirmation', // Using existing template with custom data
                                {
                                    name: user.name,
                                    entityName: 'WorkLeisure',
                                    bookingTime: `Refund of ₹${refundAmountInRupees} initiated`,
                                    bookingDate: `Your booking could not be created (${result.reason}). The refund will reflect in 5-7 business days.`,
                                }
                            );
                        }
                    } catch (emailErr) {
                        console.error('[PaymentRecovery] Failed to send refund email:', emailErr.message);
                    }
                } catch (refundErr) {
                    console.error(`[PaymentRecovery] ❌ Refund failed for transaction ${transaction._id}:`, refundErr.message);
                    transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
                    transaction.lastRecoveryAttempt = new Date();
                    await transaction.save();
                    skipped++;
                }
            } catch (txnErr) {
                console.error(`[PaymentRecovery] Error processing transaction ${transaction._id}:`, txnErr.message);
                skipped++;
            }
        }

        console.log(`[PaymentRecovery] Complete. Recovered: ${recovered}, Refunded: ${refunded}, Skipped: ${skipped}`);
        return { recovered, refunded, skipped };
    } catch (error) {
        console.error('[PaymentRecovery] Fatal error in payment recovery cron:', error);
        throw error;
    }
};

const schedulePaymentRecovery = () => {
    // Run every 5 minutes
    cron.schedule('*/5 * * * *', runPaymentRecovery);
    console.log('[PaymentRecovery] Scheduled payment recovery cron (every 5 minutes)');
};

module.exports = { schedulePaymentRecovery, runPaymentRecovery };
