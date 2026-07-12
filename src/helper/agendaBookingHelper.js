const { agenda } = require('../agenda/agendaManager');
const logger = require('../utils/logger');

/**
 * Helper to keep Agenda jobs perfectly synchronized with booking modifications.
 */

// Helper to safely get agenda (it might be null in some test environments)
const getAgenda = () => agenda;

/**
 * Cancels all pending agenda jobs (completion and reminders) for a specific booking.
 * @param {ObjectId|string} bookingId
 */
const cancelAllBookingJobs = async (bookingId) => {
  const ag = getAgenda();
  if (!ag) return;

  try {
    const numRemoved = await ag.cancel({
      name: { $in: ['complete_booking', 'booking_reminder'] },
      'data.bookingId': bookingId,
    });
    logger.info(`[Agenda] Cancelled ${numRemoved} existing jobs for booking ${bookingId}`);
  } catch (err) {
    logger.error(`[Agenda] Failed to cancel jobs for booking ${bookingId}:`, err);
  }
};

/**
 * Syncs jobs when a booking is cancelled. (Just cancels them all)
 * @param {ObjectId|string} bookingId
 */
const syncBookingCancellation = async (bookingId) => {
  await cancelAllBookingJobs(bookingId);
};

/**
 * Syncs jobs when a booking is extended.
 * Cancels the old ending jobs and schedules new ones.
 * @param {ObjectId|string} bookingId
 * @param {Date} newEndsAt
 */
const syncBookingExtension = async (bookingId, newEndsAt) => {
  const ag = getAgenda();
  if (!ag) return;

  try {
    // 1. Cancel the old `complete_booking` and the `endingSoon` reminder.
    // (We leave the `startingSoon` reminder intact if it hasn't run, though usually it has by the time they extend)
    await ag.cancel({ name: 'complete_booking', 'data.bookingId': bookingId });
    await ag.cancel({
      name: 'booking_reminder',
      'data.bookingId': bookingId,
      'data.reminderType': 'endingSoon',
    });

    // 2. Schedule the new complete_booking
    ag.schedule(newEndsAt, 'complete_booking', { bookingId });

    // 3. Schedule the new endingSoon reminder (15 mins before end)
    const endReminderTime = new Date(newEndsAt.getTime() - 15 * 60 * 1000);
    if (endReminderTime > new Date()) {
      ag.schedule(endReminderTime, 'booking_reminder', { bookingId, reminderType: 'endingSoon' });
    }

    logger.info(`[Agenda] Resynced extension jobs for booking ${bookingId}. New End: ${newEndsAt}`);
  } catch (err) {
    logger.error(`[Agenda] Failed to sync extension jobs for booking ${bookingId}:`, err);
  }
};

/**
 * Syncs jobs when a booking is completely rescheduled.
 * @param {ObjectId|string} bookingId
 * @param {Date} newStartsAt
 * @param {Date} newEndsAt
 */
const syncBookingReschedule = async (bookingId, newStartsAt, newEndsAt) => {
  const ag = getAgenda();
  if (!ag) return;

  try {
    // 1. Cancel absolutely everything
    await cancelAllBookingJobs(bookingId);

    // 2. Schedule new complete_booking
    ag.schedule(newEndsAt, 'complete_booking', { bookingId });

    // 3. Schedule new startingSoon reminder (15 mins before start)
    const startReminderTime = new Date(newStartsAt.getTime() - 15 * 60 * 1000);
    if (startReminderTime > new Date()) {
      ag.schedule(startReminderTime, 'booking_reminder', {
        bookingId,
        reminderType: 'startingSoon',
      });
    }

    // 4. Schedule new endingSoon reminder (15 mins before end)
    const endReminderTime = new Date(newEndsAt.getTime() - 15 * 60 * 1000);
    if (endReminderTime > new Date()) {
      ag.schedule(endReminderTime, 'booking_reminder', { bookingId, reminderType: 'endingSoon' });
    }

    logger.info(`[Agenda] Resynced reschedule jobs for booking ${bookingId}.`);
  } catch (err) {
    logger.error(`[Agenda] Failed to sync reschedule jobs for booking ${bookingId}:`, err);
  }
};

module.exports = {
  syncBookingCancellation,
  syncBookingExtension,
  syncBookingReschedule,
};
