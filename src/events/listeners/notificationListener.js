const eventBus = require('../eventBus');
const Entity = require('../../models/entity');
const User = require('../../models/user');
const Booking = require('../../models/booking');
const { createBookingNotification } = require('../../helper/notificationHelper');
const { formatDateIST, formatTimeIST } = require('../../utils/dateFormatters');
const logger = require('../../utils/logger');

eventBus.on('booking.completed', async ({ booking, finalAmount, userId }) => {
  try {
    const entityDoc = await Entity.findById(booking.entity_id)
      .select('owner name business_name')
      .populate('owner');

    if (entityDoc?.owner && !booking.isConfirmationSent) {
      const customer = await User.findById(userId).select('name').lean();
      await createBookingNotification(userId, entityDoc.owner._id, booking._id, {
        customerName: customer?.name || 'Customer',
        ownerName: entityDoc.owner.name || 'Owner',
        entityName: entityDoc.business_name || entityDoc.name || 'Workspace',
        bookingDate: formatDateIST(booking.starts_at),
        bookingTime: `${formatTimeIST(booking.starts_at)} - ${formatTimeIST(booking.ends_at)}`,
        guests: booking.no_of_guests || 1,
        bookingType: booking.booking_type,
        amount: finalAmount,
      });
      await Booking.findByIdAndUpdate(booking._id, { isConfirmationSent: true });
      logger.info(
        `[NotificationListener] Sent confirmation notification for booking ${booking._id}`,
      );
    }
  } catch (error) {
    logger.error(
      `[NotificationListener] Entity owner booking notification failed for booking ${booking._id}: ${error.message}`,
    );
  }
});
