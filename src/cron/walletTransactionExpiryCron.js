const cron = require('node-cron');
const mongoose = require('mongoose');
const WalletTransaction = require('../models/walletTransaction');
const User = require('../models/user');
const Entity = require('../models/entity');
const CreditPoint = require('../models/creditpoint');
const razorpayService = require('../services/razorpayService');
const { sendEmail } = require('../helper/emailService');
const logger = require('../utils/logger');

const MAX_RECOVERY_ATTEMPTS = 3;

/**
 * Send an admin alert email for stuck transactions.
 */
const sendAdminAlert = async (subject, details) => {
    try {
        const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.EMAIL_USER;
        if (!adminEmail) return;
        await sendEmail(
            adminEmail,
            `[ALERT] ${subject}`,
            'general_notification',
            {
                title: subject,
                message: typeof details === 'string' ? details : JSON.stringify(details, null, 2),
            }
        );
    } catch (err) {
        logger.error('[WalletRecovery] Failed to send admin alert:', err.message);
    }
};

/**
 * Attempt to complete a wallet transaction by crediting the entity's wallet.
 * Mirrors the logic of verifySendMoneyPayment in walletController.js.
 */
const attemptWalletCompletion = async (transaction, capturedPayment) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const entityId = transaction.entityId;
        const professionalId = transaction.professionalId;
        const amountInPaise = capturedPayment.amount; // Razorpay returns amount in paise
        const amountInPoints = amountInPaise / 100;

        const entity = await Entity.findById(entityId).session(session);
        if (!entity) {
            throw new Error(`Entity ${entityId} not found`);
        }

        const professionalUser = professionalId
            ? await User.findById(professionalId).session(session)
            : null;

        // 1. Credit the entity's wallet balance
        await Entity.findByIdAndUpdate(
            entityId,
            { $inc: { walletBalance: amountInPaise } },
            { session, new: true }
        );

        // 2. Create positive CreditPoint for entity owner (receiving)
        if (entity.owner) {
            await CreditPoint.create(
                [{
                    userId: entity.owner,
                    points: amountInPoints,
                    source: 'PURCHASE',
                    sourceId: entityId,
                    onModel: 'Entity',
                    remarks: `Received ${amountInPoints} points from ${professionalUser?.name || 'a user'} (recovered)`,
                    status: 'ACTIVE',
                }],
                { session }
            );
        }

        // 3. Create negative CreditPoint for professional (spending) — only if applicable
        // Note: In the QR payment flow, the professional pays via Razorpay (not credits).
        // We don't deduct credits here since they paid cash. We just mark the transaction complete.

        // 4. Mark transaction as completed
        transaction.status = 'completed';
        transaction.paymentId = capturedPayment.id;
        transaction.set('recoveryAttempts', (transaction.get('recoveryAttempts') || 0) + 1);
        await transaction.save({ session });

        await session.commitTransaction();
        session.endSession();

        return { success: true };
    } catch (err) {
        await session.abortTransaction();
        session.endSession();
        return { success: false, reason: err.message };
    }
};

const runWalletTransactionExpiry = async () => {
    logger.info('[WalletRecovery] Running Wallet Transaction Recovery Cron Job...');
    try {
        const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000); // 15 minutes
        const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // Only look back up to 1 week

        // Find purchase transactions stuck in pending state for more than 15 minutes, but not older than 7 days
        const pendingTransactions = await WalletTransaction.find({
            type: 'purchase',
            status: 'pending',
            createdAt: { $lt: fifteenMinutesAgo, $gt: oneWeekAgo },
            orderId: { $exists: true, $ne: null }
        }).populate('professionalId', 'name email');

        if (pendingTransactions.length === 0) {
            logger.info('[WalletRecovery] No orphaned pending wallet transactions found.');
            return { completed: 0, refunded: 0, failed: 0, skipped: 0 };
        }

        let completed = 0;
        let refunded = 0;
        let failed = 0;
        let skipped = 0;

        for (const transaction of pendingTransactions) {
            // Manual increment of attempts if field doesn't explicitly exist but we want to track loosely
            const attempts = transaction.get('recoveryAttempts') || 0;
            if (attempts >= MAX_RECOVERY_ATTEMPTS) {
                // Dead letter: alert admin about stuck transactions
                if (attempts === MAX_RECOVERY_ATTEMPTS) {
                    await sendAdminAlert(
                        'Wallet Recovery Max Retries Reached',
                        `Wallet Transaction ${transaction._id} (Order: ${transaction.orderId}, Amount: ₹${transaction.amount / 100}) has exhausted all ${MAX_RECOVERY_ATTEMPTS} recovery attempts. Manual intervention required.`
                    );
                }
                skipped++;
                continue;
            }

            logger.info(`[WalletRecovery] Checking orphaned transaction: ${transaction._id} (Order: ${transaction.orderId})`);

            try {
                // Fetch all payments for this order from Razorpay
                const response = await razorpayService.razorpay.orders.fetchPayments(transaction.orderId);
                const payments = response?.items || [];

                // Check if any payment was actually captured (success but orphaned)
                const capturedPayment = payments.find(p => p.status === 'captured');

                if (capturedPayment) {
                    // FIRST: Try to complete the wallet transaction
                    logger.info(`[WalletRecovery] Captured payment found for ${transaction._id}. Attempting wallet completion...`);

                    const completionResult = await attemptWalletCompletion(transaction, capturedPayment);

                    if (completionResult.success) {
                        logger.info(`[WalletRecovery] ✅ Wallet transaction ${transaction._id} completed successfully.`);
                        completed++;

                        // Send success email
                        const user = transaction.professionalId;
                        if (user?.email) {
                            try {
                                const entity = await Entity.findById(transaction.entityId).select('name');
                                const amountRupees = capturedPayment.amount / 100;
                                await sendEmail(
                                    user.email,
                                    'Payment Processed Successfully',
                                    'purchase_success_professional',
                                    {
                                        amount: amountRupees,
                                        entityName: entity?.name || 'the workspace',
                                    }
                                );
                            } catch (emailErr) {
                                logger.error('[WalletRecovery] Failed to send completion email:', emailErr.message);
                            }
                        }
                        continue;
                    }

                    // FALLBACK: If completion failed, refund
                    logger.warn(`[WalletRecovery] Wallet completion failed for ${transaction._id}: ${completionResult.reason}. Falling back to refund.`);

                    try {
                        const refund = await razorpayService.razorpay.payments.refund(capturedPayment.id, {
                            amount: capturedPayment.amount, // Full amount in Paise
                            notes: {
                                reason: 'Auto-refund: wallet completion failed after capture',
                                transaction_id: transaction._id.toString()
                            }
                        });

                        // Mark our transaction as reversed
                        transaction.status = 'reversed';
                        transaction.refundId = refund.id;
                        transaction.failureReason = `Wallet completion failed: ${completionResult.reason}. Auto-refunded.`;
                        transaction.set('recoveryAttempts', attempts + 1);
                        await transaction.save();
                        refunded++;

                        logger.info(`[WalletRecovery] 💰 Refunded transaction ${transaction._id}, Refund ID: ${refund.id}`);

                        // Send refund notification email
                        const user = transaction.professionalId;
                        if (user?.email) {
                            try {
                                const refundAmountRupees = capturedPayment.amount / 100;
                                await sendEmail(
                                    user.email,
                                    'QR Payment Failed - Refund Initiated',
                                    'refundNotification',
                                    {
                                        name: user.name || 'User',
                                        refundAmount: refundAmountRupees,
                                        reason: 'Your QR Code payment could not be processed.',
                                        timeline: '5-7 business days',
                                    }
                                );
                            } catch (emailErr) {
                                logger.error('[WalletRecovery] Failed to send refund email:', emailErr.message);
                            }
                        }

                    } catch (refundError) {
                        logger.error(`[WalletRecovery] ❌ Failed to refund transaction ${transaction._id}:`, refundError.message);
                        transaction.set('recoveryAttempts', attempts + 1);
                        await transaction.save();
                        skipped++;
                    }
                } else {
                    // If no payment was captured, or it failed, user abandoned the page or payment failed
                    const failedPayment = payments.find(p => p.status === 'failed');
                    transaction.status = 'failed';
                    transaction.failureReason = failedPayment ? 'Payment abandoned/failed by user' : 'Order expired without payment';
                    transaction.set('recoveryAttempts', attempts + 1);
                    await transaction.save();
                    failed++;
                    logger.info(`[WalletRecovery] Marked abandoned/failed transaction ${transaction._id} as failed.`);
                }
            } catch (checkError) {
                logger.error(`[WalletRecovery] Error checking Razorpay for transaction ${transaction._id}:`, checkError.message);
                transaction.set('recoveryAttempts', attempts + 1);
                await transaction.save();
                skipped++;
            }
        }

        logger.info(`[WalletRecovery] Complete. Processed ${pendingTransactions.length} records. Completed: ${completed}, Refunded: ${refunded}, Failed/Abandoned: ${failed}, Skipped: ${skipped}`);
        return { completed, refunded, failed, skipped };
    } catch (error) {
        logger.error('[WalletRecovery] Fatal error in Wallet Transaction Recovery Cron:', error);
    }
};

const scheduleWalletTransactionExpiry = () => {
    // Run every 15 minutes
    cron.schedule('*/15 * * * *', runWalletTransactionExpiry);
    logger.info('[WalletRecovery] Scheduled wallet transaction recovery cron (every 15 minutes)');
};

module.exports = { scheduleWalletTransactionExpiry, runWalletTransactionExpiry };
