const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Check if a specific date is an open day for an entity.
 * @param {Date} date - The date to check
 * @param {Object} entity - The entity object containing weeklyAvailability and specialHours
 * @returns {{ isOpen: boolean, shifts: Array }}
 */
const getDaySchedule = (date, entity) => {
  if (!entity || !entity.weeklyAvailability) {
    return { isOpen: true, shifts: [] };
  }

  const dateStr = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
    .toISOString()
    .split('T')[0];

  // 1. Check special hours
  if (entity.specialHours && entity.specialHours.length > 0) {
    const specialDay = entity.specialHours.find((sh) => sh.date === dateStr);
    if (specialDay) {
      const schedule = specialDay.toObject ? specialDay.toObject() : specialDay;
      return {
        isOpen: schedule.status !== 'Closed',
        shifts: schedule.shifts || [],
      };
    }
  }

  // 2. Check weekly availability
  const dayName = DAY_NAMES[date.getUTCDay()];
  let dayInfo = null;

  if (typeof entity.weeklyAvailability.get === 'function') {
    dayInfo = entity.weeklyAvailability.get(dayName);
  } else if (typeof entity.weeklyAvailability === 'object') {
    dayInfo = entity.weeklyAvailability[dayName];
  }

  if (!dayInfo) return { isOpen: true, shifts: [] };

  const schedule = dayInfo.toObject ? dayInfo.toObject() : dayInfo;

  // Backward compatibility fallback
  const shifts =
    schedule.shifts && schedule.shifts.length > 0
      ? schedule.shifts
      : schedule.open && schedule.close
        ? [{ open: schedule.open, close: schedule.close }]
        : [];

  return {
    isOpen: schedule.status !== 'Closed',
    shifts: shifts,
  };
};

/**
 * Calculate total valid operating hours across a date range,
 * skipping closed days. Used for Weekly/Monthly pricing.
 *
 * @param {Date} startsAt - Booking start datetime
 * @param {Date} endsAt - Booking end datetime
 * @param {Object} entity - Entity object containing weeklyAvailability and specialHours
 * @param {number} dailyHoursFromBooking - The hours per day the user selected (start time to end time)
 * @returns {number} Total valid hours (only counting open days)
 */
const calculateValidHours = (startsAt, endsAt, entity, dailyHoursFromBooking) => {
  let totalHours = 0;
  const currentDate = new Date(
    Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()),
  );
  const finalDate = new Date(
    Date.UTC(endsAt.getUTCFullYear(), endsAt.getUTCMonth(), endsAt.getUTCDate()),
  );

  while (currentDate <= finalDate) {
    const schedule = getDaySchedule(currentDate, entity);
    if (schedule.isOpen) {
      totalHours += dailyHoursFromBooking;
    }
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return Math.ceil(totalHours);
};

module.exports = { getDaySchedule, calculateValidHours, DAY_NAMES };
