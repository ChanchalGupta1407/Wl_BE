const cron = require('node-cron');
const Booking = require('../models/booking');
const { sendBookingReminder } = require('../helper/notificationHelper');
const logger = require('../utils/logger');


const runBookingReminder = async () => {
  // logger.info('Running Booking Reminder Cron Job...');
  try {
    const now = new Date();

    // Note: The Node server natively runs in UTC now. 
    // We explicitly convert 'now' to IST (+05:30) because the database stores `booking_start_minutes` 
    // as an integer matching the local Indian clock time (e.g. 10:00 AM = 600 minutes).
    // The cron needs to query these Indian-Time-based integers.
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const istNow = new Date(now.getTime() + IST_OFFSET_MS);

    // currentMinutes in IST (booking_start_minutes is stored in IST)
    const currentMinutes = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();

    // booking_start_date is stored as UTC midnight of the IST date (via Date.UTC),
    // so match that format for the day-range query
    const startOfDay = new Date(Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate()
    ));
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);

    // Range for dynamic reminders (Any booking starting from right now up to 15 mins away)
    const targetMinutesStart = currentMinutes;
    const targetMinutesEnd = currentMinutes + 15;

    const query = {
      booking_status: 'CONFIRMED',
      // Match bookings for "today"
      booking_start_date: {
        $gte: startOfDay,
        $lte: endOfDay,
      },
      // Match start time in minutes (approx 15 mins from now)
      booking_start_minutes: {
        $gte: targetMinutesStart,
        $lte: targetMinutesEnd,
      },
      isReminderSent: { $ne: true }, // Ensure not sent
    };

    const bookings = await Booking.find(query).populate('user_id entity_id');

    if (bookings.length > 0) {
      logger.info(`Found ${bookings.length} bookings for dynamic reminder.`);

      for (const booking of bookings) {
        try {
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


