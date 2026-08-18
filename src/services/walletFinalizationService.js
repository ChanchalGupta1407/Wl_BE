const mongoose = require('mongoose');
const WalletTransaction = require('../models/walletTransaction');
const Entity = require('../models/entity');
const User = require('../models/user');
const CreditPoint = require('../models/creditpoint');
const razorpayService = require('./razorpayService');
const logger = require('../utils/logger');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { createAndQueueNotification } = require('../services/notificationService');
const { creditsToInr, inrToCredits, creditsToPaise } = require('../config/creditConfig');

/**
 * Shared service to finalize a wallet/QR purchase transaction.
 * Can be called by Controllers, Webhooks, or Cron jobs.
 *
 * @param {String} transactionId
 * @param {Object} options { session, orderId, paymentId, signature, payment (optional razorpay payment object), isFreeBooking }
 * @returns {Object} { success, transaction, reason }
 */
const finalizeWalletTransaction = async (transactionId, options = {}) => {
  const { session: passedSession, orderId, paymentId, signature, isFreeBooking } = options;
  let payment = options.payment;

  // 1. Verify Payment outside transaction if needed
  if (!isFreeBooking && paymentId && !payment) {
    try {
      payment = await razorpayService.fetchPayment(paymentId);

      if (payment.status === 'authorized') {
        logger.info(
          `[WalletFinalizationService] Payment ${paymentId} is authorized. Attempting to capture.`,
        );
        try {
          payment = await razorpayService.capturePayment(
            paymentId,
            payment.amount / 100,
            payment.currency,
          );
        } catch (captureErr) {
          logger.error(
            `[WalletFinalizationService] Failed to capture authorized payment ${paymentId}: ${captureErr.message}`,
          );
        }
      }

      if (payment.status !== 'captured') {
        return {
          success: false,
          reason: `Payment failed - status is ${payment.status}, expected captured`,
        };
      }
    } catch (err) {
      logger.error('Error fetching Razorpay payment: %O', err);
      return { success: false, reason: 'Could not verify payment status with payment gateway' };
    }
  }

  const session = passedSession || (await mongoose.startSession());

  try {
    const result = await session.withTransaction(async (txSession) => {
      const walletTransaction = await WalletTransaction.findById(transactionId).session(txSession);
      if (!walletTransaction) throw new Error('Transaction not found');

      if (walletTransaction.status === 'completed') {
        return { success: true, isDuplicate: true, transaction: walletTransaction };
      }

      const entityId = walletTransaction.entityId;
      const professionalId = walletTransaction.professionalId;
      const amountInPaise = walletTransaction.amount;
      const amountInPoints = amountInPaise / 100;
      const creditsRedeemed = walletTransaction.pointsRedeemed || 0;
      const redeemPointsValueInINR = Math.min(
        creditsToInr(creditsRedeemed),
        amountInPaise / 100,
      );
      const discountInPaise = Math.min(creditsToPaise(creditsRedeemed), amountInPaise);
      const finalAmountInPaise = Math.max(0, amountInPaise - discountInPaise);

      if (payment && payment.amount !== finalAmountInPaise) {
        throw new Error(
          `Payment amount mismatch. Expected: ${finalAmountInPaise}, Actual: ${payment.amount}`,
        );
      }

      // Check user points balance if redeeming
      if (creditsRedeemed > 0) {
        // Balance is checked inside deductCreditPointsFIFO, no need to duplicate logic here
        // We can optionally check if they have enough balance before trying to deduct,
        // but deductCreditPointsFIFO does it anyway.
      }

      // Finalize the record
      if (finalAmountInPaise === 0 || isFreeBooking) {
        walletTransaction.status = 'completed';
        walletTransaction.paymentId = paymentId || 'CREDIT_ONLY';
      } else {
        if (!paymentId) throw new Error('Missing payment ID');
        walletTransaction.status = 'completed';
        walletTransaction.paymentId = paymentId;
      }

      const professionalUser = professionalId
        ? await User.findById(professionalId).session(txSession)
        : null;
      const entity = await Entity.findById(entityId).session(txSession);
      if (!entity) throw new Error(`Entity ${entityId} not found`);

      // Create spend points record
      if (creditsRedeemed > 0 && professionalUser) {
        const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
        await deductCreditPointsFIFO(
          professionalId,
          creditsRedeemed,
          entityId,
          'Entity',
          txSession,
        );
      }

      // Create receive points record (INR → credits via creditConfig)
      if (entity.owner) {
        const creditsReceived = inrToCredits(amountInPoints);
        await CreditPoint.create(
          [
            {
              userId: entity.owner,
              points: creditsReceived,
              amount: creditsToInr(creditsReceived),
              source: 'PURCHASE',
              sourceId: entityId,
              onModel: 'Entity',
              remarks: `Received ${creditsReceived} credits (₹${amountInPoints}) from ${professionalUser?.name || 'a user'}`,
              status: 'ACTIVE',
            },
          ],
          { session: txSession },
        );
      }

      // Calculate and apply commission
      const { calculateCommission, applyCommissionAndCreditEntity } = require('./commissionService');
      
      const discountAmountPaise = Math.min(creditsToPaise(creditsRedeemed), amountInPaise);
      
      const commissionResult = await calculateCommission({
        entityId: entityId.toString(),
        systemType: 'QRPayment',
        grossAmount: amountInPaise,
        discountAmount: discountAmountPaise,
        pgFee: 0,
      });

      // Save memory changes before commission logic
      await walletTransaction.save({ session: txSession });

      // Apply commission, update PlatformRevenueTransaction, and update WalletTransaction & Entity Wallet
      await applyCommissionAndCreditEntity({
        sourceType: 'QRPayment',
        sourceId: walletTransaction._id,
        paymentTransactionId: null,
        entityId: entityId.toString(),
        commissionResult,
        grossAmount: amountInPaise,
        isSubsidyPayment: false,
        skipReason: commissionResult.skipReason,
        session: txSession,
        existingWalletTransactionId: walletTransaction._id,
      });

      // Note: walletTransaction.amount and status have been updated by applyCommissionAndCreditEntity,
      // so we use updateOne to increment recoveryAttempts without overwriting amount
      await WalletTransaction.updateOne({ _id: walletTransaction._id }, { $inc: { recoveryAttempts: 1 } }, { session: txSession });

      // Notifications
      try {
        if (professionalId) {
          await createAndQueueNotification(
            professionalId,
            NOTIFICATION_TYPES.PURCHASE,
            'purchase_success_professional',
            { amount: amountInPoints, entityName: entity.name },
            'Payment Successful',
            `You have successfully paid ${amountInPoints} to ${entity.name}.`,
            { url: '/booking/credits' },
          );
        }

        if (entity.owner && professionalUser) {
          await createAndQueueNotification(
            entity.owner,
            NOTIFICATION_TYPES.PURCHASE,
            'purchase_success_entity',
            { amount: amountInPoints, professionalName: professionalUser.name },
            'Payment Received',
            `You have received a payment of ${amountInPoints} from ${professionalUser.name}.`,
            { url: '/entity-manager/wallet' },
          );
        }
      } catch (notifErr) {
        logger.error('Entity owner wallet notification failed: %O', notifErr);
      }

      return { success: true, isDuplicate: false, transaction: walletTransaction };
    });

    if (!passedSession) session.endSession();

    // --- Cancel Agenda Job ---
    if (result.success && !result.isDuplicate) {
      try {
        const { agenda } = require('../agenda/agendaManager');
        if (agenda) {
          await agenda.cancel({
            name: 'expire_wallet_transaction',
            'data.transactionId': new mongoose.Types.ObjectId(transactionId),
          });
          logger.info(
            `[Agenda] Cancelled pending expire_wallet_transaction job for wallet transaction ${transactionId}`,
          );
        }
      } catch (cancelErr) {
        logger.error(`[Agenda] Failed to cancel expire_wallet_transaction: ${cancelErr.message}`);
      }
    }

    return result;
  } catch (error) {
    if (!passedSession) {
      session.endSession();
    }
    logger.error(
      `[TRANSACTION] Action: finalizeWalletTransaction | Status: Error | Details: ${error.message}`,
    );
    return { success: false, reason: error.message };
  }
};

module.exports = { finalizeWalletTransaction };
