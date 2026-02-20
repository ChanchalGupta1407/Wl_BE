const cron = require('node-cron');
const Booking = require('../models/booking');
const { sendBookingReminder } = require('../helper/notificationHelper');
const logger = require('../utils/logger');


const runBookingReminder = async () => {
    // logger.info('Running Booking Reminder Cron Job...');
    try {
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const startOfDay = new Date(now);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(now);
      endOfDay.setHours(23, 59, 59, 999);
     
      // Range for 15 minutes before start
      const targetMinutesStart = currentMinutes + 14; 
      const targetMinutesEnd = currentMinutes + 16; 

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
        logger.info(`Found ${bookings.length} bookings for 15-minute reminder.`);

        for (const booking of bookings) {
          try {
            await sendBookingReminder(booking);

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


