/**
 * Calculates the end date for a subscription based on the plan's period.
 * Supports standard periods ('month', 'year', 'week', 'day') and
 * multi-month custom durations in "N months" format (e.g. "3 months", "12 months").
 */
const calculateEndDate = (now, period) => {
  const endDate = new Date(now);

  if (typeof period === 'string') {
    const multiMonthMatch = period.match(/^(\d+)\s*months?$/i);
    if (multiMonthMatch) {
      const numMonths = parseInt(multiMonthMatch[1], 10);
      endDate.setMonth(now.getMonth() + numMonths);
      return endDate;
    }
  }

  if (period === 'month') endDate.setMonth(now.getMonth() + 1);
  else if (period === 'year') endDate.setFullYear(now.getFullYear() + 1);
  else if (period === 'week') endDate.setDate(now.getDate() + 7);
  else if (period === 'day') endDate.setDate(now.getDate() + 1);
  else endDate.setDate(now.getDate() + 30);
  return endDate;
};

module.exports = { calculateEndDate };
