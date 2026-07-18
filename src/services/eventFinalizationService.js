const mongoose = require('mongoose');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const PaymentTransaction = require('../models/paymentTransaction');
const logger = require('../utils/logger');
const { assertEventPricingIntegrity, maybeNotifyEventJoin } = require('../utils/eventWorkflowUtils');
const { syncEventRemainingSeats, reserveEventSeats } = require('../utils/eventSeatUtils');
const { invalidateEventCache } = require('../utils/cache');

/**
 * Finalizes an event registration transaction.
 */
const finalizeEventTransaction = async (transactionId, paymentId, paymentEntity = {}) => {
  const session = await mongoose.startSession();
  let result = { success: false, reason: 'Unknown error' };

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

      const existingRegistration = await EventRegistration.findOne({
        eventId,
        userId,
      }).session(txSession);

      if (!existingRegistration) {
        const event = await Event.findById(eventId).session(txSession);
        if (event) {
          await assertEventPricingIntegrity(event, t, bookedSeats);
          await syncEventRemainingSeats(event, txSession);

          if (event.remainingSeats >= bookedSeats) {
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
              paymentStatus: 'Paid',
              paymentMethod: 'online',
              orderId: t.orderId,
              paymentId: paymentId,
              rawRazorpayDetails: paymentEntity,
              paidAmount: Number(t.amount || 0),
              joinedStatus: 'Confirmed',
            });

            await registration.save({ session: txSession });
            await reserveEventSeats(event, bookedSeats, txSession);

            t.status = 'completed';
            t.paymentId = paymentId;
            t.completedAt = new Date();
            await t.save({ session: txSession });

            logger.info(
              `[EventFinalization] Successfully processed event registration for user ${userId} and event ${eventId}`,
            );

            const qrcode = require('qrcode');
            const qrData = JSON.stringify({
              registrationId: registration._id,
              eventId: event._id,
            });
            const qrCodeBase64 = await qrcode.toDataURL(qrData);

            const notificationResult = {
              success: true,
              message: 'Event registration completed successfully',
              sendJoinEmail: true,
              data: { registration, qrCodeBase64 },
            };
            maybeNotifyEventJoin(notificationResult, userId);
            invalidateEventCache();

            result = { success: true, registration };
          } else {
            logger.error(
              `[EventFinalization] Fallback failed: Not enough seats for event ${eventId}`,
            );
            t.status = 'payment_captured_booking_failed';
            await t.save({ session: txSession });
            result = { success: false, reason: 'Not enough seats' };
          }
        } else {
          result = { success: false, reason: 'Event not found' };
        }
      } else {
        logger.info(
          `[EventFinalization] Registration already exists for user ${userId} and event ${eventId}. Marking transaction as completed.`,
        );
        t.status = 'completed';
        t.paymentId = paymentId;
        t.completedAt = new Date();
        await t.save({ session: txSession });
        result = { success: true, isDuplicate: true };
      }
    });
  } catch (err) {
    logger.error(`[EventFinalization] Error finalizing event registration: ${err.message}`);
    result = { success: false, reason: err.message };
  } finally {
    await session.endSession();
  }

  return result;
};

module.exports = { finalizeEventTransaction };
