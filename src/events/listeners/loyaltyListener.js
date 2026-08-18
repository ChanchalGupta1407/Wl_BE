const eventBus = require('../eventBus');
const Booking = require('../../models/booking');
const logger = require('../../utils/logger');

// Credits are awarded when booking_status becomes COMPLETED (see creditRewardService + bookingJobs).
// This listener intentionally does not mint credits at payment time.
eventBus.on('booking.completed', async ({ booking, userId, pointsEarned }) => {
  try {
    if (pointsEarned > 0 && booking?._id) {
      logger.info(
        `[LoyaltyListener] Booking ${booking._id} paid — ${pointsEarned} credits pending until completion`,
      );
    }
  } catch (error) {
    logger.error(
      `[LoyaltyListener] Post-payment hook failed for booking ${booking?._id}: ${error.message}`,
    );
  }
});
