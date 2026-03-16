const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
const User = require('../models/user');
const Entity = require('../models/entity');
const PromoCode = require('../models/promoCodes');
const razorpayService = require('../services/razorpayService');
const emailService = require('../helper/emailService');
const logger = require('../utils/logger');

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
    const startsAt = new Date(bookingData.starts_at);
    const endsAt = new Date(bookingData.ends_at);
    const now = new Date();

    if (isNaN(startsAt) || isNaN(endsAt)) {
        return { success: false, reason: 'Invalid booking time data' };
    }

    if (startsAt < now) {
        return { success: false, reason: 'Booking start time has already passed' };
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

        const conflictingBooking = await Booking.findOne({
            entity_id: bookingData.entity_id,
            booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
            table_no: { $in: tableNos },
            starts_at: { $lt: endsAt },
            ends_at: { $gt: startsAt },
        }).session(session);

        if (conflictingBooking) {
            await session.abortTransaction();
            session.endSession();
            return { success: false, reason: 'Table is already booked for this time slot' };
        }

        const originalAmount = transaction.amount;
        const finalAmount = transaction.finalAmount ?? originalAmount;
        const redeemPointsValue = transaction.redeemPointsValueInINR || 0;
        const pointsToRedeem = transaction.pointsRedeemed || 0;

        // --- Promo Code Handling ---
        let appliedPromo = null;
        if (bookingData.promo_code) {
            try {
                const promoQuery = {
                    code: String(bookingData.promo_code).toUpperCase().trim(),
                    is_active: true,
                };

                // Check global first, then entity-specific, WITH a write lock
                appliedPromo = await PromoCode.findOneAndUpdate(
                    { ...promoQuery, is_global: true },
                    { $set: { updatedAt: new Date() } },
                    { session, new: true }
                );
                
                if (!appliedPromo) {
                    appliedPromo = await PromoCode.findOneAndUpdate(
                        { ...promoQuery, entity_id: bookingData.entity_id, is_global: false },
                        { $set: { updatedAt: new Date() } },
                        { session, new: true }
                    );
                }

                if (appliedPromo) {
                    // Validate promo is still usable
                    const isExpired = appliedPromo.valid_until && appliedPromo.valid_until < new Date();
                    const isMaxedOut = appliedPromo.max_uses > 0 && appliedPromo.current_uses >= appliedPromo.max_uses;
                    const isOneTimeUsed = appliedPromo.special_promo_config?.one_time_per_user &&
                        appliedPromo.used_by_users.some(u => u.user_id.toString() === userId.toString());

                    if (isExpired || isMaxedOut || isOneTimeUsed || !appliedPromo.apply_to_bookings) {
                        logger.warn(`[PaymentRecovery] Promo ${bookingData.promo_code} no longer valid for user ${userId}, creating booking without promo.`);
                        appliedPromo = null; // Skip promo but still create booking
                    } else {
                        // Increment usage
                        appliedPromo.current_uses += 1;
                        if (appliedPromo.special_promo_config?.one_time_per_user) {
                            appliedPromo.used_by_users.push({
                                user_id: userId,
                                used_at: new Date(),
                            });
                        }
                        await appliedPromo.save({ session });
                    }
                }
            } catch (promoErr) {
                logger.warn(`[PaymentRecovery] Promo code lookup failed for ${bookingData.promo_code}: ${promoErr.message}. Creating booking without promo.`);
                appliedPromo = null;
            }
        }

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
        };

        const newBooking = new Booking(bookingDoc);
        await newBooking.save({ session });

        // --- Credit Point Deduction (if points were redeemed) ---
        if (pointsToRedeem > 0) {
            const userCreditResult = await CreditPoint.aggregate([
                { $match: { userId: new mongoose.Types.ObjectId(userId), status: 'ACTIVE' } },
                { $group: { _id: null, totalPoints: { $sum: '$points' } } },
            ]).session(session);

            const userCreditBalance = userCreditResult.length > 0 ? userCreditResult[0].totalPoints : 0;

            if (userCreditBalance >= pointsToRedeem) {
                await CreditPoint.create(
                    [{
                        userId,
                        points: -pointsToRedeem,
                        source: 'BOOKING_DISCOUNT',
                        sourceId: newBooking._id,
                        onModel: 'Booking',
                        remarks: `Redeemed ${pointsToRedeem} points (recovered booking)`,
                        status: 'ACTIVE',
                    }],
                    { session }
                );
                newBooking.points_redeemed = pointsToRedeem;
                await newBooking.save({ session });
            } else {
                logger.warn(`[PaymentRecovery] User ${userId} has insufficient credit balance (${userCreditBalance}) for ${pointsToRedeem} points. Skipping point deduction.`);
            }
        }

        // Award credit points for the payment
        const { calculateFinalBookingPrice, calculatePointsEarned } = require('../services/pricingService');
        const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);
        const entityForPricing = await Entity.findById(bookingData.entity_id).session(session);

        const pricingResult = await calculateFinalBookingPrice(
            userId,
            bookingData.booking_type,
            startsAt,
            endsAt,
            durationHours,
            bookingData.no_of_guests,
            entityForPricing ? entityForPricing.weeklyAvailability : null,
            bookingData.promo_code,
            bookingData.entity_id
        );

        const pointsEarned = calculatePointsEarned(finalAmount, durationHours);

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

        // Update promo with booking ID reference
        if (appliedPromo && appliedPromo.special_promo_config?.one_time_per_user) {
            const lastEntry = appliedPromo.used_by_users[appliedPromo.used_by_users.length - 1];
            if (lastEntry) {
                lastEntry.booking_id = newBooking._id;
                await appliedPromo.save({ session });
            }
        }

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
const sendAdminAlert = async (subject, details) => {
    try {
        const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.EMAIL_USER;
        if (!adminEmail) return;
        await emailService.sendEmail(
            adminEmail,
            `[ALERT] ${subject}`,
            'general_notification',
            {
                title: subject,
                message: typeof details === 'string' ? details : JSON.stringify(details, null, 2),
            }
        );
    } catch (err) {
        logger.error('[PaymentRecovery] Failed to send admin alert:', err.message);
    }
};

const runPaymentRecovery = async () => {
    logger.info('[PaymentRecovery] Running payment recovery cron...');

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
            logger.info('[PaymentRecovery] No orphaned transactions found.');
            return { recovered: 0, refunded: 0, skipped: 0 };
        }

        logger.info(`[PaymentRecovery] Found ${orphanedTransactions.length} orphaned transactions.`);

        let recovered = 0;
        let refunded = 0;
        let skipped = 0;

        for (const transaction of orphanedTransactions) {
            try {
                // Idempotency check: Atomically verify it hasn't been processed by another worker
                const lockedTxn = await PaymentTransaction.findOneAndUpdate(
                  { _id: transaction._id, bookingId: { $exists: false } },
                  { $set: { processing_cron: true } },
                  { new: true }
                );
                
                if (!lockedTxn) {
                    logger.info(`[PaymentRecovery] Transaction ${transaction._id} already processed or processing by another worker. Skipping.`);
                    skipped++;
                    continue;
                }
                
                // Dead letter check: alert admin if max attempts reached
                if ((transaction.recoveryAttempts || 0) >= MAX_RECOVERY_ATTEMPTS - 1) {
                    await sendAdminAlert(
                        'Payment Recovery Max Retries Reached',
                        `Transaction ${transaction._id} (Payment: ${transaction.paymentId}, User: ${transaction.user}, Amount: ₹${transaction.finalAmount || transaction.amount}) has exhausted all ${MAX_RECOVERY_ATTEMPTS} recovery attempts. Manual intervention required.`
                    );
                }

                // Step 1: Verify payment is actually captured on Razorpay
                let payment;
                try {
                    payment = await razorpayService.fetchPayment(transaction.paymentId);
                } catch (fetchErr) {
                    logger.warn(`[PaymentRecovery] Could not fetch payment ${transaction.paymentId}: ${fetchErr.message}`);
                    transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
                    transaction.lastRecoveryAttempt = new Date();
                    
                    await PaymentTransaction.updateOne(
                        { _id: transaction._id },
                        { 
                            $set: { 
                                recoveryAttempts: transaction.recoveryAttempts, 
                                lastRecoveryAttempt: transaction.lastRecoveryAttempt 
                            },
                            $unset: { processing_cron: "" }
                        }
                    );
                    skipped++;
                    continue;
                }

                if (payment.status !== 'captured') {
                    logger.info(`[PaymentRecovery] Payment ${transaction.paymentId} status is '${payment.status}', not captured. Skipping.`);
                    // If payment failed on Razorpay side, mark transaction as failed
                    if (['failed', 'refunded'].includes(payment.status)) {
                        transaction.status = payment.status === 'refunded' ? 'refunded' : 'failed';
                        await PaymentTransaction.updateOne(
                            { _id: transaction._id },
                            { 
                                $set: { status: transaction.status },
                                $unset: { processing_cron: "" }
                            }
                        );
                    } else {
                        await PaymentTransaction.updateOne(
                            { _id: transaction._id },
                            { $unset: { processing_cron: "" } }
                        );
                    }
                    skipped++;
                    continue;
                }

                // Step 2: Try to create the booking
                logger.info(`[PaymentRecovery] Attempting booking creation for transaction ${transaction._id}...`);
                const result = await attemptBookingCreation(transaction);

                if (result.success) {
                    logger.info(`[PaymentRecovery] ✅ Booking created successfully for transaction ${transaction._id}, booking ${result.booking._id}`);
                    recovered++;

                    // Send booking confirmation email
                    try {
                        const user = await User.findById(transaction.user);
                        const entity = await Entity.findById(result.booking.entity_id);
                        if (user?.email) {
                            const { formatDateIST, formatTimeIST } = require('../utils/dateFormatters');
                            await emailService.sendEmail(
                                user.email,
                                'Booking Confirmed (Recovered)',
                                'bookingCreatedConfirmation',
                                {
                                    name: user.name,
                                    entityName: entity?.business_name || entity?.name || 'WorkLeisure',
                                    bookingTime: formatTimeIST(result.booking.starts_at),
                                    bookingDate: formatDateIST(result.booking.starts_at),
                                }
                            );
                        }
                    } catch (emailErr) {
                        logger.error('[PaymentRecovery] Failed to send booking confirmation email:', emailErr.message);
                    }
                    
                    // Clear the processing flag
                    await PaymentTransaction.updateOne(
                        { _id: transaction._id },
                        { $unset: { processing_cron: "" } }
                    );
                    continue;
                }

                // Step 3: Booking creation failed — issue refund
                logger.info(`[PaymentRecovery] Booking creation failed for transaction ${transaction._id}: ${result.reason}. Issuing refund...`);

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
                    
                    await PaymentTransaction.updateOne(
                        { _id: transaction._id },
                        { 
                            $set: { 
                                status: transaction.status,
                                refundId: transaction.refundId,
                                refundAmount: transaction.refundAmount,
                                recoveryAttempts: transaction.recoveryAttempts,
                                lastRecoveryAttempt: transaction.lastRecoveryAttempt
                            },
                            $unset: { processing_cron: "" }
                        }
                    );
                    refunded++;

                    logger.info(`[PaymentRecovery] 💰 Refund issued for transaction ${transaction._id}, refund ID: ${refund.id}`);

                    // Send refund notification email
                    try {
                        const user = await User.findById(transaction.user);
                        if (user?.email) {
                            await emailService.sendEmail(
                                user.email,
                                'Booking Failed - Refund Initiated',
                                'refundNotification',
                                {
                                    name: user.name,
                                    refundAmount: refundAmountInRupees,
                                    reason: result.reason,
                                    timeline: '5-7 business days',
                                }
                            );
                        }
                    } catch (emailErr) {
                        logger.error('[PaymentRecovery] Failed to send refund email:', emailErr.message);
                    }
                } catch (refundErr) {
                    logger.error(`[PaymentRecovery] ❌ Refund failed for transaction ${transaction._id}:`, refundErr.message);
                    transaction.recoveryAttempts = (transaction.recoveryAttempts || 0) + 1;
                    transaction.lastRecoveryAttempt = new Date();
                    
                    await PaymentTransaction.updateOne(
                        { _id: transaction._id },
                        { 
                            $set: { 
                                recoveryAttempts: transaction.recoveryAttempts,
                                lastRecoveryAttempt: transaction.lastRecoveryAttempt
                            },
                            $unset: { processing_cron: "" }
                        }
                    );
                    skipped++;
                }
            } catch (txnErr) {
                logger.error(`[PaymentRecovery] Error processing transaction ${transaction._id}:`, txnErr.message);
                // Clear flag on generic error
                await PaymentTransaction.updateOne(
                    { _id: transaction._id },
                    { $unset: { processing_cron: "" } }
                ).catch(() => {});
                skipped++;
            }
        }

        logger.info(`[PaymentRecovery] Complete. Recovered: ${recovered}, Refunded: ${refunded}, Skipped: ${skipped}`);
        return { recovered, refunded, skipped };
    } catch (error) {
        logger.error('[PaymentRecovery] Fatal error in payment recovery cron:', error);
        throw error;
    }
};

module.exports = { runPaymentRecovery };
