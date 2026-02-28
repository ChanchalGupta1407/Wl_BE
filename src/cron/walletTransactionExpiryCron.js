const cron = require('node-cron');
const WalletTransaction = require('../models/walletTransaction');
const User = require('../models/user');
const razorpayService = require('../services/razorpayService');
const { sendEmail } = require('../helper/emailService');

const MAX_RECOVERY_ATTEMPTS = 3;

const runWalletTransactionExpiry = async () => {
    console.log('[WalletRecovery] Running Wallet Transaction Recovery Cron Job...');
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
            console.log('[WalletRecovery] No orphaned pending wallet transactions found.');
            return { refunded: 0, failed: 0, skipped: 0 };
        }

        let refunded = 0;
        let failed = 0;
        let skipped = 0;

        for (const transaction of pendingTransactions) {
            // Manual increment of attempts if field doesn't explicitly exist but we want to track loosely
            const attempts = transaction.get('recoveryAttempts') || 0;
            if (attempts >= MAX_RECOVERY_ATTEMPTS) {
                skipped++;
                continue;
            }

            console.log(`[WalletRecovery] Checking orphaned transaction: ${transaction._id} (Order: ${transaction.orderId})`);

            try {
                // Fetch all payments for this order from Razorpay
                const response = await razorpayService.razorpay.orders.fetchPayments(transaction.orderId);
                const payments = response?.items || [];

                // Check if any payment was actually captured (success but orphaned)
                const capturedPayment = payments.find(p => p.status === 'captured');

                if (capturedPayment) {
                    console.log(`[WalletRecovery] Orphaned Wallet Payment found (${transaction._id})! Initiating auto-refund for Payment ID: ${capturedPayment.id}`);

                    try {
                        // Initiate refund for the captured payment, as we did not process the wallet balance update.
                        const refund = await razorpayService.razorpay.payments.refund(capturedPayment.id, {
                            amount: capturedPayment.amount, // Full amount in Paise as standard Razorpay direct API
                            notes: {
                                reason: 'Auto-refund: Send Money QR Payment orphaned in backend',
                                transaction_id: transaction._id.toString()
                            }
                        });

                        // Mark our transaction as reversed
                        transaction.status = 'reversed';
                        transaction.failureReason = 'Payment orphaned and auto-refunded via Cron';
                        transaction.set('recoveryAttempts', attempts + 1);
                        await transaction.save();
                        refunded++;

                        console.log(`[WalletRecovery] 💰 Successfully refunded and reversed transaction ${transaction._id}, Refund ID: ${refund.id}`);

                        // Send Email Notification
                        const user = transaction.professionalId;
                        if (user?.email) {
                            try {
                                const refundAmountRupees = capturedPayment.amount / 100;
                                await sendEmail(
                                    user.email,
                                    'QR Payment Failed - Refund Initiated',
                                    'bookingCreatedConfirmation', // Reuse existing template structure
                                    {
                                        name: user.name || 'User',
                                        entityName: 'WorkLeisure', // Or populate entityId for the name
                                        bookingTime: `Refund of ₹${refundAmountRupees} initiated`,
                                        bookingDate: 'Your QR Code payment could not be processed. An automatic refund has been initiated and will reflect in 5-7 business days.',
                                    }
                                );
                            } catch (emailErr) {
                                console.error('[WalletRecovery] Failed to send refund email:', emailErr.message);
                            }
                        }

                    } catch (refundError) {
                        console.error(`[WalletRecovery] ❌ Failed to refund captured orphan ${transaction._id}:`, refundError.message);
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
                    console.log(`[WalletRecovery] Marked abandoned/failed transaction ${transaction._id} as failed.`);
                }
            } catch (checkError) {
                console.error(`[WalletRecovery] Error checking Razorpay for transaction ${transaction._id}:`, checkError.message);
                transaction.set('recoveryAttempts', attempts + 1);
                await transaction.save();
                skipped++;
            }
        }

        console.log(`[WalletRecovery] Complete. Processed ${pendingTransactions.length} records. Refunded: ${refunded}, Failed/Abandoned: ${failed}, Skipped: ${skipped}`);
        return { refunded, failed, skipped };
    } catch (error) {
        console.error('[WalletRecovery] Fatal error in Wallet Transaction Recovery Cron:', error);
    }
};

const scheduleWalletTransactionExpiry = () => {
    // Run every 15 minutes
    cron.schedule('*/15 * * * *', runWalletTransactionExpiry);
    console.log('[WalletRecovery] Scheduled wallet transaction recovery cron (every 15 minutes)');
};

module.exports = { scheduleWalletTransactionExpiry, runWalletTransactionExpiry };
