const Booking = require('../../models/booking');
const logger = require('../../utils/logger');
const notificationHelper = require('../../helper/notificationHelper');
const { emitBookingEvent } = require('../../utils/socketService');
const { awardBookingCompletionCredits } = require('../../services/creditRewardService');

module.exports = function (agenda) {
  // 1. Complete Booking
  agenda.define('complete_booking', async (job) => {
    const { bookingId } = job.attrs.data;
    try {
      const lockedBooking = await Booking.findOneAndUpdate(
        { _id: bookingId, booking_status: 'CONFIRMED' },
        { $set: { booking_status: 'COMPLETED' } },
        { new: true },
      );

      if (lockedBooking) {
        logger.info(`[Agenda] Booking ${bookingId} successfully marked as COMPLETED.`);
        await awardBookingCompletionCredits(bookingId);
      } else {
        logger.info(`[Agenda] Booking ${bookingId} was not CONFIRMED or not found.`);
      }
    } catch (error) {
      logger.error(`[Agenda] Error completing booking ${bookingId}:`, error);
      throw error;
    }
  });

  // 1.5 Award Booking Credits
  agenda.define('award_booking_credits', async (job) => {
    const { bookingId } = job.attrs.data;
    try {
      const booking = await Booking.findById(bookingId);
      if (booking && ['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(booking.booking_status)) {
        const points = await awardBookingCompletionCredits(bookingId);
        logger.info(`[Agenda] Awarded ${points} credits for booking ${bookingId} 30 mins after booking start.`);
      } else {
        logger.info(`[Agenda] Booking ${bookingId} was not eligible for credits (status: ${booking?.booking_status}).`);
      }
    } catch (error) {
      logger.error(`[Agenda] Error awarding credits for booking ${bookingId}:`, error);
      throw error;
    }
  });

  // 2. Booking Reminder
  agenda.define('booking_reminder', async (job) => {
    const { bookingId, reminderType } = job.attrs.data; // reminderType: 'startingSoon' or 'endingSoon'
    try {
      const booking = await Booking.findById(bookingId).populate('user_id entity_id');
      if (!booking || booking.booking_status !== 'CONFIRMED') {
        logger.info(
          `[Agenda] Booking reminder skipped for ${bookingId} (not confirmed or not found).`,
        );
        return;
      }

      const diffMs =
        (reminderType === 'endingSoon' ? booking.ends_at : booking.starts_at) - new Date();
      let minutesLeft = Math.round(diffMs / (1000 * 60));
      if (minutesLeft < 0) minutesLeft = 0;

      if (reminderType === 'startingSoon' && !booking.isReminderSent) {
        await notificationHelper.sendBookingReminder(booking, minutesLeft);
        emitBookingEvent({
          action: 'reminder',
          booking: booking.toObject(),
          userId: booking.user_id?._id,
          entityOwnerId: booking.entity_id?.owner,
          entityName: booking.entity_id?.name,
          extra: { reminderType: 'startingSoon', minutesLeft },
        });
        booking.isReminderSent = true;
        await booking.save();
        logger.info(
          `[Agenda] Start reminder sent for booking ${bookingId} (${minutesLeft} mins left)`,
        );
      } else if (reminderType === 'endingSoon' && !booking.isEndReminderSent) {
        emitBookingEvent({
          action: 'reminder',
          booking: booking.toObject(),
          userId: booking.user_id?._id,
          entityOwnerId: booking.entity_id?.owner,
          entityName: booking.entity_id?.name,
          extra: { reminderType: 'endingSoon', minutesLeft },
        });
        booking.isEndReminderSent = true;
        await booking.save();
        logger.info(
          `[Agenda] End reminder sent for booking ${bookingId} (${minutesLeft} mins left)`,
        );
      }
    } catch (error) {
      logger.error(`[Agenda] Error sending reminder for booking ${bookingId}:`, error);
      throw error;
    }
  });
};
