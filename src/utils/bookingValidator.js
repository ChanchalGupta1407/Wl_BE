const ErrorHandler = require('./errorHandler');
const { getDaySchedule } = require('./availabilityUtils');

/**
 * Validates if the given booking times fall within the entity's operating hours and rules.
 * Throws an ErrorHandler if validation fails.
 *
 * @param {Object} options
 * @param {string} options.bookingType - 'Day', 'Weekly', or 'Monthly'
 * @param {Date} options.startsAt - Booking start datetime
 * @param {Date} options.endsAt - Booking end datetime
 * @param {Object} options.entity - Entity's full object with specialHours and weeklyAvailability
 * @param {Date} [options.now] - Current datetime (defaults to new Date())
 * @param {boolean} [options.isExtension=false] - Whether this is a booking extension
 */
exports.validateBookingTimes = ({
  bookingType,
  startsAt,
  endsAt,
  entity,
  now = new Date(),
  isExtension = false,
}) => {
  // Validate endsAt is strictly after startsAt
  if (endsAt <= startsAt) {
    throw new ErrorHandler('ends_at must be after starts_at', 400);
  }

  // 15-minute cutoff rule for new bookings
  if (!isExtension) {
    const CUTOFF_MINUTES = 15;
    const cutoffTime = new Date(startsAt.getTime() - CUTOFF_MINUTES * 60 * 1000);
    if (now >= cutoffTime) {
      throw new ErrorHandler(
        `Booking must be made at least ${CUTOFF_MINUTES} minutes before the start time`,
        400,
      );
    }
  }

  // Day-range type validation
  const toDateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const startDay = toDateOnly(startsAt);
  const endDay = toDateOnly(endsAt);
  const diffDays = Math.round((endDay - startDay) / (24 * 60 * 60 * 1000)) + 1;

  if (bookingType === 'Weekly' && diffDays !== 7) {
    throw new ErrorHandler('Weekly booking must be exactly 7 days', 400);
  }
  if (bookingType === 'Day' && diffDays >= 7) {
    throw new ErrorHandler('Day booking must be less than 7 days', 400);
  }

  // WeeklyAvailability validation for Day bookings / Extensions
  // For Weekly/Monthly, spanning closed days is allowed (handled in pricing)
  if (bookingType === 'Day' || isExtension) {
    // Check the start day for Day bookings, or the extended end day for extensions
    const targetDate = isExtension ? endsAt : startsAt;
    const schedule = getDaySchedule(targetDate, entity);

    if (!schedule.isOpen || !schedule.shifts || schedule.shifts.length === 0) {
      throw new ErrorHandler(`The workspace is closed on the selected day`, 400);
    }

    const startMinutes = startsAt.getUTCHours() * 60 + startsAt.getUTCMinutes();
    const endMinutes = endsAt.getUTCHours() * 60 + endsAt.getUTCMinutes();
    const bookingDurationMins = Math.round((endsAt - startsAt) / 60000);

    const isValidShift = schedule.shifts.some((shift) => {
      const [oh, om] = (shift.open || '00:00').split(':').map(Number);
      const [ch, cm] = (shift.close || '23:59').split(':').map(Number);
      const openMin = oh * 60 + om;
      const closeMin = ch * 60 + cm;
      const isOvernight = closeMin < openMin;

      const isTimeInShift = (min) => {
        if (isOvernight) return min >= openMin || min <= closeMin;
        return min >= openMin && min <= closeMin;
      };

      const startValid = isExtension || isTimeInShift(startMinutes);
      const endValid = isTimeInShift(endMinutes);

      if (startValid && endValid) {
        // Prevent booking from spanning across a gap outside the shift
        // by verifying the booking duration isn't longer than the shift itself
        const shiftDurationMins = isOvernight ? (1440 - openMin) + closeMin : closeMin - openMin;
        if (bookingDurationMins <= shiftDurationMins) {
          return true;
        }
      }
      return false;
    });

    if (!isValidShift) {
      const shiftsText = schedule.shifts
        .map((s) => `${s.open} - ${s.close}`)
        .join(', ');
      throw new ErrorHandler(
        `Booking times fall outside valid operating shifts (${shiftsText})`,
        400,
      );
    }
  }
};
