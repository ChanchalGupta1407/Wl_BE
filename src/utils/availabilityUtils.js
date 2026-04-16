const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Check if a specific date is an open day for an entity.
 * @param {Date} date - The date to check
 * @param {Map|Object} weeklyAvailability - Entity's weekly availability schedule
 * @returns {{ isOpen: boolean, open: string|null, close: string|null }}
 */
const getDaySchedule = (date, weeklyAvailability) => {
  if (!weeklyAvailability) return { isOpen: true, open: null, close: null };

  const dayName = DAY_NAMES[date.getDay()];
  let dayInfo = null;

  if (typeof weeklyAvailability.get === 'function') {
    dayInfo = weeklyAvailability.get(dayName);
  } else if (typeof weeklyAvailability === 'object') {
    dayInfo = weeklyAvailability[dayName];
  }

  if (!dayInfo) return { isOpen: true, open: null, close: null };

  // Convert Mongoose subdocument to plain object if needed
  const schedule = dayInfo.toObject ? dayInfo.toObject() : dayInfo;

  return {
    isOpen: schedule.status !== 'Closed',
    open: schedule.open || null,
    close: schedule.close || null,
  };
};

/**
 * Calculate total valid operating hours across a date range,
 * skipping closed days. Used for Weekly/Monthly pricing.
 *
 * @param {Date} startsAt - Booking start datetime
 * @param {Date} endsAt - Booking end datetime
 * @param {Map|Object} weeklyAvailability - Entity's weekly availability
 * @param {number} dailyHoursFromBooking - The hours per day the user selected (start time to end time)
 * @returns {number} Total valid hours (only counting open days)
 */
const calculateValidHours = (startsAt, endsAt, weeklyAvailability, dailyHoursFromBooking) => {
  let totalHours = 0;
  const currentDate = new Date(
    Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()),
  );
  const finalDate = new Date(
    Date.UTC(endsAt.getUTCFullYear(), endsAt.getUTCMonth(), endsAt.getUTCDate()),
  );

  while (currentDate <= finalDate) {
    const schedule = getDaySchedule(currentDate, weeklyAvailability);
    if (schedule.isOpen) {
      totalHours += dailyHoursFromBooking;
    }
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return Math.ceil(totalHours);
};

module.exports = { getDaySchedule, calculateValidHours, DAY_NAMES };
