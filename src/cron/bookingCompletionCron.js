const cron = require('node-cron');
const Booking = require('../models/booking');

const scheduleBookingCompletion = () => {
  // Run every hour at minute 0
  cron.schedule('0 * * * *', async () => {
    console.log('Running Booking Completion Cron Job...');
    try {
      const now = new Date();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const query = {
        booking_status: 'CONFIRMED',
        $or: [
          { booking_end_date: { $lt: today } },
          {
            booking_end_date: today,
            booking_end_minutes: { $lt: currentMinutes },
          },
        ],
      };

      const result = await Booking.updateMany(query, { booking_status: 'COMPLETED' });
      console.log(`Booking Completion Cron: Updated ${result.modifiedCount} bookings to COMPLETED.`);
    } catch (error) {
      console.error('Error in Booking Completion Cron:', error);
    }
  });
};

module.exports = scheduleBookingCompletion;
