const eventBus = require('../eventBus');
const mongoose = require('mongoose');
const logger = require('../../utils/logger');

eventBus.on('booking.completed', async ({ booking, transactionId }) => {
  try {
    const { agenda } = require('../../agenda/agendaManager');
    if (!agenda) return;

    // 0. Cancel any pending recover_payment jobs for this transaction
    try {
      await agenda.cancel({
        name: 'recover_payment',
        'data.transactionId': new mongoose.Types.ObjectId(transactionId),
      });
      logger.info(
        `[AgendaListener] Cancelled pending recover_payment job for transaction ${transactionId}`,
      );
    } catch (cancelErr) {
      logger.error(`[AgendaListener] Failed to cancel recover_payment: ${cancelErr.message}`);
    }

    // 1. Schedule completion exactly at ends_at
    agenda.schedule(booking.ends_at, 'complete_booking', { bookingId: booking._id });

    // 2. Schedule start reminder (15 mins before start)
    const startReminderTime = new Date(booking.starts_at.getTime() - 15 * 60 * 1000);
    if (startReminderTime > new Date()) {
      agenda.schedule(startReminderTime, 'booking_reminder', {
        bookingId: booking._id,
        reminderType: 'startingSoon',
      });
    }

    // 3. Schedule end reminder (30 mins before end)
    const endReminderTime = new Date(booking.ends_at.getTime() - 30 * 60 * 1000);
    if (endReminderTime > new Date()) {
      agenda.schedule(endReminderTime, 'booking_reminder', {
        bookingId: booking._id,
        reminderType: 'endingSoon',
      });
    }

    // 4. Schedule credit distribution 30 mins after booking start
    const creditAwardTime = new Date(booking.starts_at.getTime() + 30 * 60 * 1000);
    agenda.schedule(creditAwardTime, 'award_booking_credits', { bookingId: booking._id });

    logger.info(`[AgendaListener] Scheduled lifecycle jobs for new booking ${booking._id}`);
  } catch (error) {
    logger.error(
      `[AgendaListener] Failed to schedule booking lifecycle jobs for booking ${booking._id}: ${error.message}`,
    );
  }
});
