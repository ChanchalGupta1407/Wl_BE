const cron = require('node-cron');
const Booking = require('../models/booking');
const { sendBookingReminder } = require('../helper/notificationHelper');
const logger = require('../utils/logger');

const scheduleBookingReminder = () => {
  // Run every minute
  cron.schedule('* * * * *', async () => {
    // logger.info('Running Booking Reminder Cron Job...');
    try {
      const now = new Date();

      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutesStart = currentMinutes + 14;
      const targetMinutesEnd = currentMinutes + 16;


      const query = {
        booking_status: 'CONFIRMED',
        booking_start_date: {
          $gte: startOfDay,
          $lt: endOfDay,
        },
        booking_start_minutes: {
          $gte: targetMinutesStart,
          $lte: targetMinutesEnd,
        },
        isReminderSent: false,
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
    } catch (error) {
      logger.error('Error in Booking Reminder Cron:', error);
    }
  });
};

module.exports = scheduleBookingReminder;
