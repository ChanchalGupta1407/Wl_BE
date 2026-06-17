const Booking = require('../models/booking');
const logger = require('../utils/logger');

const runBookingCompletion = async () => {
  logger.info('[BookingCompletion] Running Booking Completion Cron Job...');
  try {
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    // Simple query: any confirmed booking whose ends_at has passed
    const query = {
      booking_status: 'CONFIRMED',
      ends_at: { $lt: now },
    };

    const bookingsToComplete = await Booking.find(query);
    let modifiedCount = 0;
    let skippedCount = 0;

    for (const booking of bookingsToComplete) {
      // Idempotency check: Atomically verify it hasn't been processed
      const lockedBooking = await Booking.findOneAndUpdate(
        { _id: booking._id, processing_cron: { $ne: true } },
        { $set: { processing_cron: true } },
        { new: true }
      );

      if (!lockedBooking) {
        skippedCount++;
        continue;
      }

      try {
        lockedBooking.booking_status = 'COMPLETED';
        await lockedBooking.save();
        modifiedCount++;
      } catch (err) {
        logger.error(`[BookingCompletion] Error processing completion for booking ${lockedBooking._id}:`, err);
      } finally {
        await Booking.updateOne(
          { _id: lockedBooking._id },
          { $unset: { processing_cron: '' } }
        ).catch(() => {});
      }
    }

    if (modifiedCount > 0 || skippedCount > 0) {
      logger.info(`[BookingCompletion] Updated ${modifiedCount} bookings to COMPLETED. Skipped: ${skippedCount}.`);
    }
    return { modifiedCount };
  } catch (error) {
    logger.error('[BookingCompletion] Error in Booking Completion Cron:', error);
    throw error;
  }
};

module.exports = { runBookingCompletion };
