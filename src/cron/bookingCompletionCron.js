const cron = require('node-cron');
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

    const result = await Booking.updateMany(query, { booking_status: 'COMPLETED' });
    logger.info(`[BookingCompletion] Updated ${result.modifiedCount} bookings to COMPLETED.`);
    return result;
  } catch (error) {
    logger.error('[BookingCompletion] Error in Booking Completion Cron:', error);
    throw error;
  }
};

const scheduleBookingCompletion = () => {
  // Run every 5 minutes
  cron.schedule('*/5 * * * *', runBookingCompletion);
  logger.info('[BookingCompletion] Scheduled booking completion cron (every 5 minutes)');
};

module.exports = { scheduleBookingCompletion, runBookingCompletion };
