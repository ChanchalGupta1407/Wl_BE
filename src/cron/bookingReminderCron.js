const Booking = require('../models/booking');
const notificationHelper = require('../helper/notificationHelper');
const { emitBookingEvent } = require('../utils/socketService');
const logger = require('../utils/logger');

const runBookingReminder = async () => {
  try {
    const now = new Date();

    // ─── Starting Soon (14–16 min window) ───
    const fourteenMinFromNow = new Date(now.getTime() + 14 * 60 * 1000);
    const sixteenMinFromNow = new Date(now.getTime() + 16 * 60 * 1000);

    const startingSoonQuery = {
      booking_status: 'CONFIRMED',
      starts_at: {
        $gte: fourteenMinFromNow,
        $lte: sixteenMinFromNow,
      },
      isReminderSent: { $ne: true },
      reminderRetryCount: { $lt: 3 },
    };

    const startingSoon = await Booking.find(startingSoonQuery).populate('user_id entity_id');

    if (startingSoon.length > 0) {
      logger.info(`[BookingReminder] Found ${startingSoon.length} bookings starting soon.`);

      for (const booking of startingSoon) {
        try {
          const diffMs = booking.starts_at - now;
          let minutesLeft = Math.round(diffMs / (1000 * 60));
          if (minutesLeft < 0) minutesLeft = 0;

          // Send email / push notification (existing behavior)
          await notificationHelper.sendBookingReminder(booking, minutesLeft);

          // Emit socket event for real-time UI update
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
            `[BookingReminder] Start reminder sent for booking ${booking._id} (${minutesLeft} mins left)`,
          );
        } catch (err) {
          logger.error(
            `[BookingReminder] Failed to send start reminder for booking ${booking._id}:`,
            err,
          );
          booking.reminderRetryCount = (booking.reminderRetryCount || 0) + 1;
          await booking.save();
        }
      }
    }

    // ─── Ending Soon (28–32 min window) ───
    const twentyEightMinFromNow = new Date(now.getTime() + 28 * 60 * 1000);
    const thirtyTwoMinFromNow = new Date(now.getTime() + 32 * 60 * 1000);

    const endingSoonQuery = {
      booking_status: 'CONFIRMED',
      ends_at: {
        $gte: twentyEightMinFromNow,
        $lte: thirtyTwoMinFromNow,
      },
      isEndReminderSent: { $ne: true },
      reminderRetryCount: { $lt: 3 },
    };

    const endingSoon = await Booking.find(endingSoonQuery).populate('user_id entity_id');

    if (endingSoon.length > 0) {
      logger.info(`[BookingReminder] Found ${endingSoon.length} bookings ending soon.`);

      for (const booking of endingSoon) {
        try {
          const diffMs = booking.ends_at - now;
          let minutesLeft = Math.round(diffMs / (1000 * 60));
          if (minutesLeft < 0) minutesLeft = 0;

          // Emit socket event for real-time UI update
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
            `[BookingReminder] End reminder sent for booking ${booking._id} (${minutesLeft} mins left)`,
          );
        } catch (err) {
          logger.error(
            `[BookingReminder] Failed to send end reminder for booking ${booking._id}:`,
            err,
          );
          booking.reminderRetryCount = (booking.reminderRetryCount || 0) + 1;
          await booking.save();
        }
      }
    }

    return startingSoon.length + endingSoon.length;
  } catch (error) {
    logger.error('[BookingReminder] Error in Booking Reminder Cron:', error);
    throw error;
  }
};

module.exports = { runBookingReminder };
