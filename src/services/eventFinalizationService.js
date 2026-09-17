const mongoose = require('mongoose');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const PaymentTransaction = require('../models/paymentTransaction');
const logger = require('../utils/logger');
const razorpayService = require('./razorpayService');
const {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
} = require('../utils/eventWorkflowUtils');
const { syncEventRemainingSeats, reserveEventSeats } = require('../utils/eventSeatUtils');
const { invalidateEventCache } = require('../utils/cache');

const toPaise = (value) => Math.round(Number(value || 0) * 100);

/**
 * Verifies that money actually arrived for this transaction.
 *
 * Every gate here is unconditional whenever the transaction owes money. The previous
 * implementation wrapped its checks in `if (orderId && paymentId && signature)` and
 * `if (paymentId)`, both read straight from the request body — so omitting those fields skipped
 * verification entirely and minted a Paid, Confirmed registration for free.
 *
 * Runs OUTSIDE the mongo session: these are network calls, and holding transaction locks across
 * them both stalls other writers and re-runs the calls on every transient retry.
 *
 * @returns {{ok: true, payment: object|null} | {ok: false, reason: string}}
 */
const verifyEventPaymentArrived = async (transaction, options) => {
  const {
    orderId,
    paymentId,
    signature,
    payment: providedPayment,
    skipSignatureValidation,
  } = options;

  const owed = Number(transaction.amount || 0);

  if (owed <= 0) {
    // A genuinely free registration. Reachable only for an order this server minted as free —
    // never selectable by what the client sends.
    if (!String(transaction.orderId || '').startsWith('order_free_')) {
      return {
        ok: false,
        reason: 'Zero-amount finalization is not permitted for this transaction',
      };
    }
    return { ok: true, payment: null };
  }

  if (!skipSignatureValidation) {
    if (!orderId || !paymentId || !signature) {
      return { ok: false, reason: 'Payment verification details are required' };
    }
    if (String(orderId) !== String(transaction.orderId)) {
      return { ok: false, reason: 'Order does not match transaction' };
    }
    if (!razorpayService.verifyPaymentSignature(orderId, paymentId, signature)) {
      return { ok: false, reason: 'Invalid payment signature' };
    }
  }

  const effectivePaymentId = paymentId || transaction.paymentId;
  if (!effectivePaymentId) {
    return { ok: false, reason: 'Missing payment id' };
  }

  let payment = providedPayment;
  if (!payment) {
    try {
      payment = await razorpayService.fetchPayment(effectivePaymentId);
    } catch (err) {
      logger.error(
        `[EventFinalization] Could not fetch payment ${effectivePaymentId}: ${err.message}`,
      );
      return { ok: false, reason: 'Could not verify payment status with payment gateway' };
    }
  }

  if (payment?.status !== 'captured') {
    return { ok: false, reason: `Payment not captured (status: ${payment?.status || 'unknown'})` };
  }
  // Binds the payment to THIS order and THIS amount — otherwise any captured payment id the
  // caller happens to know finalizes any pending transaction.
  if (String(payment.order_id) !== String(transaction.orderId)) {
    return { ok: false, reason: 'Payment does not belong to this order' };
  }
  if (Number(payment.amount) !== toPaise(owed)) {
    return { ok: false, reason: 'Payment amount mismatch' };
  }
  if (String(payment.currency) !== String(transaction.currency)) {
    return { ok: false, reason: 'Payment currency mismatch' };
  }

  return { ok: true, payment };
};

/**
 * Finalizes an event registration transaction. Single authority for every path that turns a
 * captured payment into a confirmed registration: the interactive verify endpoint, the Razorpay
 * redirect callback, the webhook fallback, and the recovery job.
 *
 * @param {string} transactionId
 * @param {object} options
 * @param {string} [options.orderId]
 * @param {string} [options.paymentId]
 * @param {string} [options.signature]
 * @param {object} [options.payment] Already-fetched Razorpay payment entity, if the caller has one.
 * @param {boolean} [options.skipSignatureValidation] For server-side callers (webhook, recovery
 *   job) whose authenticity is established upstream. Amount/order/capture checks still run.
 * @param {string} [options.actorUserId] When present, the transaction must belong to this user.
 */
const finalizeEventTransaction = async (transactionId, options = {}) => {
  const {
    orderId = null,
    paymentId = null,
    signature = null,
    payment: providedPayment = null,
    skipSignatureValidation = false,
    actorUserId = null,
  } = options;

  const transaction = await PaymentTransaction.findById(transactionId);
  if (!transaction) return { success: false, reason: 'Transaction not found' };
  if (transaction.type !== 'event_registration') {
    return { success: false, reason: 'Transaction is not an event registration' };
  }
  if (actorUserId && String(transaction.user) !== String(actorUserId)) {
    return { success: false, reason: 'Transaction does not belong to the current user' };
  }

  // Replay of a transaction we already finalized: idempotent success.
  if (transaction.status === 'completed') {
    const registration = transaction.registrationId
      ? await EventRegistration.findById(transaction.registrationId)
      : null;
    return { success: true, isDuplicate: true, registration };
  }
  if (transaction.status === 'refunded' || transaction.status === 'failed') {
    return { success: false, reason: `Transaction is already ${transaction.status}` };
  }

  const verification = await verifyEventPaymentArrived(transaction, {
    orderId,
    paymentId,
    signature,
    payment: providedPayment,
    skipSignatureValidation,
  });
  if (!verification.ok) {
    logger.warn(
      `[EventFinalization] Rejected transaction ${transactionId}: ${verification.reason}`,
    );
    return { success: false, reason: verification.reason };
  }

  const payment = verification.payment;
  const resolvedPaymentId = paymentId || transaction.paymentId || null;

  const session = await mongoose.startSession();
  let result = { success: false, reason: 'Unknown error' };
  let committed = null;

  try {
    await session.withTransaction(async (txSession) => {
      const t = await PaymentTransaction.findById(transactionId).session(txSession);
      if (!t) throw new Error('Transaction not found');
      if (t.status === 'completed') {
        result = { success: true, isDuplicate: true };
        return;
      }

      const eventId = t.metadata?.eventId;
      const userId = t.user;
      const bookedSeats = Number(t.metadata?.bookedSeats || 1);

      const event = await Event.findById(eventId).session(txSession);
      if (!event) {
        result = { success: false, reason: 'Event not found' };
        return;
      }

      const existingRegistration = await EventRegistration.findOne({ eventId, userId }).session(
        txSession,
      );

      if (existingRegistration) {
        if (t.registrationId && String(t.registrationId) === String(existingRegistration._id)) {
          // This transaction created that registration — a genuine replay.
          t.status = 'completed';
          t.paymentId = resolvedPaymentId;
          t.completedAt = new Date();
          await t.save({ session: txSession });
          result = { success: true, isDuplicate: true, registration: existingRegistration };
          return;
        }
        // Money was captured for a registration this transaction did NOT create. Marking it
        // completed here would silently keep the cash; route it to the refund arm instead.
        logger.error(
          `[EventFinalization] User ${userId} already registered for event ${eventId} via another transaction; flagging ${t._id} for refund.`,
        );
        t.status = 'payment_captured_booking_failed';
        t.failureReason = 'Already registered for this event';
        await t.save({ session: txSession });
        result = { success: false, reason: 'You are already registered for this event' };
        return;
      }

      await assertEventPricingIntegrity(event, t, bookedSeats);

      // Sync BEFORE the save, reserve AFTER it: syncing after would count the new registration
      // twice, and reserving before would leave the seat held if the save then failed.
      await syncEventRemainingSeats(event, txSession);
      if (event.remainingSeats < bookedSeats) {
        logger.error(`[EventFinalization] Not enough seats for event ${eventId}`);
        t.status = 'payment_captured_booking_failed';
        t.failureReason = 'Not enough seats';
        await t.save({ session: txSession });
        result = { success: false, reason: 'Not enough seats' };
        return;
      }

      const registration = new EventRegistration({
        eventId: event._id,
        userId,
        bookedSeats,
        totalAmount: t.amount,
        seatPrice: Number(t.metadata?.seatPrice || 0),
        subtotal: Number(t.metadata?.subtotal || 0),
        couponCode: t.metadata?.couponCode || '',
        couponDiscount: Number(t.metadata?.couponDiscount || 0),
        groupOfferPeople: t.metadata?.groupOfferPeople || null,
        // Carried from the order snapshot, so the stored tier is always the one that was priced.
        ticketTierId: t.metadata?.ticketTierId || null,
        ticketCategory: t.metadata?.ticketCategory || 'General',
        paymentStatus: 'Paid',
        paymentMethod: 'online',
        orderId: t.orderId,
        paymentId: resolvedPaymentId,
        razorpaySignature: signature || undefined,
        rawRazorpayDetails: payment || undefined,
        paidAmount: Number(t.amount || 0),
        joinedStatus: 'Confirmed',
      });

      await registration.save({ session: txSession });
      await reserveEventSeats(event, bookedSeats, txSession);

      t.status = 'completed';
      t.paymentId = resolvedPaymentId;
      t.registrationId = registration._id;
      t.completedAt = new Date();
      await t.save({ session: txSession });

      if (t.amount > 0) {
        const PlatformRevenueTransaction = require('../models/platformRevenueTransaction');
        const WalletTransaction = require('../models/walletTransaction');
        const User = require('../models/user');

        const amountPaise = Math.round(t.amount * 100);
        const commissionPaise = Math.round(amountPaise * 0.10);
        const hostPayoutPaise = amountPaise - commissionPaise;

        const Entity = require('../models/entity');
        
        const hostEntity = await Entity.findOne({ owner: event.hostId }).session(txSession);
        
        const revenueTx = new PlatformRevenueTransaction({
          sourceType: 'EventTicket',
          sourceId: registration._id,
          paymentTransactionId: t._id,
          ...(hostEntity ? { entityId: hostEntity._id } : { professionalId: event.hostId }),
          grossAmount: amountPaise,
          baseAmount: amountPaise,
          platformCommission: commissionPaise,
          entityPayout: hostPayoutPaise,
          calculationType: 'percentage',
          baseVariable: 'gross_total',
          percentageApplied: 10,
          status: 'settled',
        });
        await revenueTx.save({ session: txSession });

        const lockedUntilDate = new Date(event.endDateTime || event.startDateTime);
        lockedUntilDate.setDate(lockedUntilDate.getDate() + 7);

        const walletTx = new WalletTransaction({
          ...(hostEntity ? { entityId: hostEntity._id } : { professionalId: event.hostId }),
          eventId: event._id,
          amount: hostPayoutPaise,
          type: 'event_ticket',
          status: 'completed',
          lockedUntil: lockedUntilDate,
          platformRevenueTransactionId: revenueTx._id,
        });
        await walletTx.save({ session: txSession });

        if (hostEntity) {
          await Entity.findByIdAndUpdate(
            hostEntity._id,
            { $inc: { walletBalance: hostPayoutPaise } },
            { session: txSession },
          );
        } else {
          await User.findByIdAndUpdate(
            event.hostId,
            { $inc: { walletBalance: hostPayoutPaise } },
            { session: txSession },
          );
        }
      }

      logger.info(
        `[EventFinalization] Registered user ${userId} for event ${eventId} | seats=${bookedSeats} | tier=${registration.ticketCategory}`,
      );

      committed = { registration, userId, eventId: event._id };
      result = { success: true, registration };
    });
  } catch (err) {
    logger.error(`[EventFinalization] Error finalizing event registration: ${err.message}`);
    result = { success: false, reason: err.message };
  } finally {
    await session.endSession();
  }

  // Side effects only after the transaction actually commits — withTransaction retries its
  // callback on transient errors, which would otherwise send duplicate emails.
  if (committed) {
    try {
      const qrcode = require('qrcode');
      result.qrCodeBase64 = await qrcode.toDataURL(
        JSON.stringify({
          registrationId: committed.registration._id,
          eventId: committed.eventId,
        }),
      );
    } catch (err) {
      logger.error(`[EventFinalization] QR generation failed: ${err.message}`);
    }

    maybeNotifyEventJoin(
      {
        success: true,
        message: 'Event registration completed successfully',
        sendJoinEmail: true,
        data: { registration: committed.registration, qrCodeBase64: result.qrCodeBase64 },
      },
      committed.userId,
    );
    invalidateEventCache();
  }

  return result;
};

module.exports = { finalizeEventTransaction };
