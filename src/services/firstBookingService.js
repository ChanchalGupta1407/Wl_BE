const Booking = require('../models/booking');
const PromoCode = require('../models/promoCodes');

/** Booking statuses that count as having used the first-booking offer. */
const FIRST_BOOKING_CONSUMED_STATUSES = ['CONFIRMED', 'ACTIVE', 'COMPLETED'];

/**
 * Returns true if the user already has a non-cancelled booking (i.e. no longer eligible for first-booking-free).
 * Cancelled and failed/pending bookings do not consume eligibility.
 *
 * @param {string|import('mongoose').Types.ObjectId} userId
 * @param {string|import('mongoose').Types.ObjectId|null} [excludeBookingId]
 */
const hasUserConsumedFirstBookingOffer = async (userId, excludeBookingId = null) => {
  const query = {
    user_id: userId,
    booking_status: { $in: FIRST_BOOKING_CONSUMED_STATUSES },
  };
  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }
  const count = await Booking.countDocuments(query);
  return count > 0;
};

/**
 * Returns true when the user qualifies for a first-booking-free promo.
 */
const isEligibleForFirstBookingFree = async (userId, excludeBookingId = null) => {
  return !(await hasUserConsumedFirstBookingOffer(userId, excludeBookingId));
};

/**
 * Finds an active first-booking-only promo (global preferred, then entity-specific).
 * Includes hidden promos so the offer can still be auto-applied by the backend.
 */
const findActiveFirstBookingPromo = async (entityId = null) => {
  const now = new Date();
  const baseFilter = {
    is_active: true,
    apply_to_bookings: true,
    'special_promo_config.first_booking_only': true,
    $or: [{ valid_until: null }, { valid_until: { $gte: now } }],
  };

  let promo = await PromoCode.findOne({ ...baseFilter, is_global: true }).sort({ createdAt: -1 });
  if (!promo && entityId) {
    promo = await PromoCode.findOne({
      ...baseFilter,
      entity_id: entityId,
      is_global: { $ne: true },
    }).sort({ createdAt: -1 });
  }
  return promo;
};

/**
 * Checks whether a first-booking promo's guest/hour caps allow this booking.
 * Returns null if OK, otherwise an error message.
 */
const getFirstBookingPromoConstraintError = (promo, durationHours, guests) => {
  const specialConfig = promo?.special_promo_config || {};
  if (specialConfig.max_booking_hours && durationHours > specialConfig.max_booking_hours) {
    return `This promo code is only valid for bookings up to ${specialConfig.max_booking_hours} hours`;
  }
  if (specialConfig.max_guests && guests && guests > specialConfig.max_guests) {
    return `This promo code is only valid for up to ${specialConfig.max_guests} guests`;
  }
  if (promo.max_uses > 0 && promo.current_uses >= promo.max_uses) {
    return 'Promo code has reached its usage limit';
  }
  return null;
};

module.exports = {
  FIRST_BOOKING_CONSUMED_STATUSES,
  hasUserConsumedFirstBookingOffer,
  isEligibleForFirstBookingFree,
  findActiveFirstBookingPromo,
  getFirstBookingPromoConstraintError,
};
