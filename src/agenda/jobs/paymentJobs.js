const PaymentTransaction = require('../../models/paymentTransaction');
const WalletTransaction = require('../../models/walletTransaction');
const User = require('../../models/user');
const Entity = require('../../models/entity');
const razorpayService = require('../../services/razorpayService');
const emailService = require('../../helper/emailService');
const logger = require('../../utils/logger');
const { finalizeBookingTransaction } = require('../../services/bookingFinalizationService');
const { finalizeWalletTransaction } = require('../../services/walletFinalizationService');
const FoodOrder = require('../../models/FoodOrder');
const { refundFoodOrder } = require('../../services/foodOrderRefundService');
const { reverseCommissionAndDebitEntity } = require('../../services/bookingFinalizationService');

const MAX_RECOVERY_ATTEMPTS = 3;

const sendAdminAlert = async (subject, details) => {
  try {
    const adminEmail = process.env.ADMIN_ALERT_EMAIL || process.env.EMAIL_USER;
    if (!adminEmail) return;
    await emailService.sendEmail(adminEmail, `[ALERT] ${subject}`, 'general_notification', {
      title: subject,
      message: typeof details === 'string' ? details : JSON.stringify(details, null, 2),
    });
  } catch (err) {
    logger.error('[Agenda] Failed to send admin alert:', err.message);
  }
};

module.exports = function (agenda) {
  // 1. Recover Payment (Booking)
  agenda.define('recover_payment', async (job) => {
    const { transactionId } = job.attrs.data;
    logger.info(`[Agenda] Running payment recovery for transaction ${transactionId}`);

    try {
      const transaction = await PaymentTransaction.findById(transactionId);
      if (!transaction) return;

      // Check if already processed
      if (
        transaction.bookingId ||
        transaction.status === 'completed' ||
        transaction.status === 'refunded'
      ) {
        logger.info(`[Agenda] Transaction ${transactionId} already processed. Skipping.`);
        return;
      }

      const attempts = transaction.recoveryAttempts || 0;
      if (attempts >= MAX_RECOVERY_ATTEMPTS) {
        await sendAdminAlert(
          'Payment Recovery Max Retries Reached',
          `Transaction ${transaction._id} has exhausted all ${MAX_RECOVERY_ATTEMPTS} recovery attempts. Manual intervention required.`,
        );
        return;
      }

      // Step 1: Verify payment on Razorpay
      let payment;
      if (transaction.paymentId && transaction.paymentId !== 'CREDIT_ONLY') {
        payment = await razorpayService.fetchPayment(transaction.paymentId);
      } else if (transaction.orderId) {
        const order = await razorpayService.fetchOrder(transaction.orderId);
        if (order && (order.status === 'paid' || order.status === 'attempted')) {
          const paymentsData = await razorpayService.fetchOrderPayments(transaction.orderId);
          payment = paymentsData?.items?.find(
            (p) => p.status === 'captured' || p.status === 'authorized',
          );

          if (payment && payment.status === 'authorized') {
            try {
              payment = await razorpayService.capturePayment(
                payment.id,
                payment.amount / 100,
                payment.currency,
              );
            } catch (err) {
              logger.error(
                `[Agenda] Failed to capture authorized payment ${payment.id}: ${err.message}`,
              );
            }
          }
          if (payment) {
            transaction.paymentId = payment.id;
            await transaction.save();
          }
        }
      }

      if (!payment || payment.status !== 'captured') {
        logger.info(
          `[Agenda] Payment for ${transactionId} is not captured. Re-scheduling if attempts < MAX`,
        );
        transaction.recoveryAttempts = attempts + 1;
        transaction.lastRecoveryAttempt = new Date();
        if (['failed', 'refunded'].includes(payment?.status)) {
          transaction.status = payment.status === 'refunded' ? 'refunded' : 'failed';
        }
        await transaction.save();

        if (transaction.recoveryAttempts < MAX_RECOVERY_ATTEMPTS) {
          // Reschedule in 15 mins
          agenda.schedule('in 15 minutes', 'recover_payment', { transactionId });
        } else {
          if (transaction.status === 'pending') {
            transaction.status = 'failed';
            transaction.failureReason = 'Payment abandoned/failed after max attempts';
            await transaction.save();
          }
        }
        return;
      }

      // Step 2: Attempt Finalization based on type
      let result;
      if (transaction.type === 'event_registration') {
        const { finalizeEventTransaction } = require('../../services/eventFinalizationService');
        // Server-side recovery: authenticity is established by having fetched the payment from
        // Razorpay directly, so there is no client signature to check. Amount/order/capture
        // binding still runs inside the finalizer.
        result = await finalizeEventTransaction(transaction._id, {
          paymentId: transaction.paymentId,
          payment,
          skipSignatureValidation: true,
        });
      } else if (transaction.type === 'extension') {
        const {
          finalizeExtensionTransaction,
        } = require('../../services/extensionFinalizationService');
        result = await finalizeExtensionTransaction(transaction, transaction.paymentId);
      } else {
        result = await finalizeBookingTransaction(transaction._id, {
          paymentId: transaction.paymentId,
          payment: payment,
          isFreeBooking: transaction.finalAmount === 0,
          skipSignatureValidation: true,
        });
      }

      if (result.success) {
        logger.info(`[Agenda] Transaction ${transactionId} finalized successfully.`);
        try {
          const user = await User.findById(transaction.user);
          const entity = await Entity.findById(result.booking.entity_id);
          if (user?.email) {
            const { formatDateIST, formatTimeIST } = require('../../utils/dateFormatters');
            await emailService.sendEmail(
              user.email,
              'Booking Confirmed (Recovered)',
              'bookingCreatedConfirmation',
              {
                name: user.name,
                entityName: entity?.business_name || entity?.name || 'WorkLeisure',
                bookingTime: formatTimeIST(result.booking.starts_at),
                bookingDate: formatDateIST(result.booking.starts_at),
              },
            );
          }
        } catch (emailErr) {}
        return;
      }

      // Step 3: Refund if creation failed
      logger.info(
        `[Agenda] Finalization failed for ${transactionId}: ${result.reason}. Issuing refund...`,
      );
      try {
        const refundAmount = transaction.finalAmount || transaction.amount;
        const refund = await razorpayService.createRefund(transaction.paymentId, refundAmount, {
          reason: `Auto-refund: finalization failed - ${result.reason}`,
        });

        transaction.status = 'refunded';
        transaction.refundId = refund.id;
        transaction.refundAmount = refundAmount;
        transaction.recoveryAttempts = attempts + 1;
        transaction.lastRecoveryAttempt = new Date();
        await transaction.save();

        try {
          const user = await User.findById(transaction.user);
          if (user?.email) {
            await emailService.sendEmail(
              user.email,
              'Booking Failed - Refund Initiated',
              'refundNotification',
              {
                name: user.name,
                refundAmount: refundAmount,
                reason: result.reason,
                timeline: '5-7 business days',
              },
            );
          }
        } catch (emailErr) {}
      } catch (refundErr) {
        logger.error(`[Agenda] Refund failed for ${transactionId}:`, refundErr.message);
        transaction.recoveryAttempts = attempts + 1;
        transaction.lastRecoveryAttempt = new Date();
        await transaction.save();
        if (transaction.recoveryAttempts < MAX_RECOVERY_ATTEMPTS) {
          agenda.schedule('in 15 minutes', 'recover_payment', { transactionId });
        } else {
          if (transaction.status === 'pending') {
            transaction.status = 'failed';
            transaction.failureReason = 'Refund failed after max attempts';
            await transaction.save();
          }
        }
      }
    } catch (err) {
      logger.error(`[Agenda] Error in recover_payment:`, err);
    }
  });

  // 2. Expire Wallet Transaction
  agenda.define('expire_wallet_transaction', async (job) => {
    const { transactionId } = job.attrs.data;
    try {
      const transaction = await WalletTransaction.findById(transactionId).populate(
        'professionalId',
        'name email',
      );
      if (!transaction || transaction.status !== 'pending') return;

      const attempts = transaction.recoveryAttempts || 0;
      if (attempts >= MAX_RECOVERY_ATTEMPTS) {
        await sendAdminAlert(
          'Wallet Recovery Max Retries Reached',
          `Wallet Transaction ${transaction._id} has exhausted all ${MAX_RECOVERY_ATTEMPTS} attempts.`,
        );
        return;
      }

      const response = await razorpayService.razorpay.orders.fetchPayments(transaction.orderId);
      const payments = response?.items || [];
      const capturedPayment = payments.find((p) => p.status === 'captured');

      if (capturedPayment) {
        const completionResult = await finalizeWalletTransaction(transaction._id, {
          paymentId: capturedPayment.id,
          payment: capturedPayment,
          isFreeBooking: false,
        });

        if (completionResult.success) {
          logger.info(`[Agenda] Wallet transaction ${transaction._id} completed successfully.`);
          const user = transaction.professionalId;
          if (user?.email) {
            const entity = await Entity.findById(transaction.entityId).select('name');
            await emailService
              .sendEmail(
                user.email,
                'Payment Processed Successfully',
                'purchase_success_professional',
                {
                  amount: capturedPayment.amount / 100,
                  entityName: entity?.name || 'the workspace',
                },
              )
              .catch(() => {});
          }
          return;
        }

        // Fallback refund
        try {
          const refund = await razorpayService.razorpay.payments.refund(capturedPayment.id, {
            amount: capturedPayment.amount,
            notes: {
              reason: 'Auto-refund: wallet completion failed',
              transaction_id: transaction._id.toString(),
            },
          });
          transaction.status = 'reversed';
          transaction.refundId = refund.id;
          transaction.failureReason = `Completion failed: ${completionResult.reason}`;
          transaction.recoveryAttempts = attempts + 1;
          await transaction.save();

          const user = transaction.professionalId;
          if (user?.email) {
            await emailService
              .sendEmail(user.email, 'QR Payment Failed - Refund Initiated', 'refundNotification', {
                name: user.name || 'User',
                refundAmount: capturedPayment.amount / 100,
                reason: 'QR Code payment failed',
                timeline: '5-7 days',
              })
              .catch(() => {});
          }
        } catch (refundErr) {
          transaction.recoveryAttempts = attempts + 1;
          await transaction.save();
          if (transaction.recoveryAttempts < MAX_RECOVERY_ATTEMPTS) {
            agenda.schedule('in 15 minutes', 'expire_wallet_transaction', { transactionId });
          } else {
            if (transaction.status === 'pending') {
              transaction.status = 'failed';
              transaction.failureReason = 'Refund failed after max attempts';
              await transaction.save();
            }
          }
        }
      } else {
        // Abandoned
        transaction.status = 'failed';
        transaction.failureReason = payments.find((p) => p.status === 'failed')
          ? 'Payment abandoned/failed'
          : 'Order expired';
        transaction.recoveryAttempts = attempts + 1;
        await transaction.save();
      }
    } catch (err) {
    } catch (err) {
      logger.error(`[Agenda] Error in expire_wallet_transaction:`, err);
    }
  });

  agenda.define('process_expired_food_order_refunds', async (job) => {
    try {
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const expiredOrders = await FoodOrder.find({
        status: 'REJECTED',
        refundStatus: 'pending_user_choice',
        updatedAt: { $lt: twentyFourHoursAgo }
      });

      if (!expiredOrders.length) return;

      logger.info(`[Agenda] Found ${expiredOrders.length} expired food order refunds to process.`);

      for (const order of expiredOrders) {
        order.refundMode = 'original';
        
        const refundResult = await refundFoodOrder(order, { 
          reason: order.cancellationReason || 'Order rejected by entity (Auto-fallback to original payment)', 
          cancelledBy: 'entity', 
          refundMode: 'original',
          refundPercentage: 100 
        });

        try {
          if (refundResult.refundStatus === 'processed') {
            await reverseCommissionAndDebitEntity({
              sourceType: 'FoodOrder',
              sourceId: order._id,
              reversalPercentage: 100,
              reason: 'food_order_rejected_auto',
              refundId: order.refundId || null,
            });
          }
        } catch (reversalError) {
          logger.error(`[COMMISSION-REVERSAL] FoodOrder ${order._id} payout reversal failed: ${reversalError.message}`);
        }
      }
    } catch (err) {
      logger.error(`[Agenda] Error in process_expired_food_order_refunds:`, err);
    }
  });
};
