const cron = require('node-cron');
const Booking = require('../models/booking');
const notificationHelper = require('../helper/notificationHelper');
const logger = require('../utils/logger');


const runBookingReminder = async () => {
  try {
    const now = new Date();

    // Simple: find bookings starting in the next ~15 minutes
    const fourteenMinFromNow = new Date(now.getTime() + 14 * 60 * 1000);
    const sixteenMinFromNow = new Date(now.getTime() + 16 * 60 * 1000);

    const query = {
      booking_status: 'CONFIRMED',
      starts_at: {
        $gte: fourteenMinFromNow,
        $lte: sixteenMinFromNow,
      },
      isReminderSent: { $ne: true },
    };

    const bookings = await Booking.find(query).populate('user_id entity_id');

    if (bookings.length > 0) {
      logger.info(`Found ${bookings.length} bookings for dynamic reminder.`);

      for (const booking of bookings) {
        try {
          await notificationHelper.sendBookingReminder(booking);
          // Calculate dynamically how many minutes are exactly left
          let minutesLeft = booking.booking_start_minutes - currentMinutes;
          if (minutesLeft < 0) minutesLeft = 0; // fallback just in case of weird cross-day timing

          await sendBookingReminder(booking, minutesLeft);

          booking.isReminderSent = true;
          await booking.save();
          logger.info(`Reminder sent for booking ${booking._id}`);
        } catch (err) {
          logger.error(`Failed to send reminder for booking ${booking._id}:`, err);
        }
      }
    }
    return bookings.length;
  } catch (error) {
    logger.error('Error in Booking Reminder Cron:', error);
    throw error;
  }
};

const scheduleBookingReminder = () => {
  // Run every minute
  cron.schedule('* * * * *', runBookingReminder);
};

module.exports = { scheduleBookingReminder, runBookingReminder };
