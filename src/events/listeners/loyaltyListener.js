const eventBus = require('../eventBus');
const CreditPoint = require('../../models/creditpoint');
const Booking = require('../../models/booking');
const { calculatePointsEarned } = require('../../services/pricingService');
const logger = require('../../utils/logger');

eventBus.on('booking.completed', async ({ booking, userId, pointsEarned }) => {
  try {
    if (pointsEarned > 0) {
      await CreditPoint.create([
        {
          userId,
          points: pointsEarned,
          source: 'BOOKING_PAYMENT',
          sourceId: booking._id,
          onModel: 'Booking',
          remarks: `Earned ${pointsEarned} points`,
          status: 'ACTIVE',
        },
      ]);
      await Booking.findByIdAndUpdate(booking._id, { points_earned: pointsEarned });
      logger.info(
        `[LoyaltyListener] Credited ${pointsEarned} points to user ${userId} for booking ${booking._id}`,
      );
    }
  } catch (error) {
    logger.error(
      `[LoyaltyListener] Failed to credit points for booking ${booking._id}: ${error.message}`,
    );
  }
});
