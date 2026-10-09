/**
 * Billing cycle helpers: "1_day", "3 days", "1_month", "month", etc.
 * Used for local end dates and Razorpay plan period + interval.
 */

const UNIT_ALIASES = {
  d: 'day',
  day: 'day',
  days: 'day',
  w: 'week',
  week: 'week',
  weeks: 'week',
  m: 'month',
  month: 'month',
  months: 'month',
  y: 'year',
  yr: 'year',
  yrs: 'year',
  year: 'year',
  years: 'year',
};

const RAZORPAY_PERIOD = {
  day: 'daily',
  week: 'weekly',
  month: 'monthly',
  year: 'yearly',
};

const singularUnit = (raw) => UNIT_ALIASES[String(raw || '').toLowerCase()] || null;

/**
 * @returns {{ count: number, unit: 'day'|'week'|'month'|'year' }}
 */
const parseBillingDuration = (raw, fallbackPeriod = 'month') => {
  const fallbackUnit = singularUnit(fallbackPeriod) || 'month';

  if (raw == null || String(raw).trim() === '') {
    return { count: 1, unit: fallbackUnit };
  }

  const s = String(raw).toLowerCase().trim().replace(/_/g, ' ');

  const numbered = s.match(/(\d+)\s*(days?|weeks?|months?|years?|yrs?|day|week|month|year|yr|d|w|m|y)\b/);
  if (numbered) {
    const count = Math.max(1, parseInt(numbered[1], 10) || 1);
    const unit = singularUnit(numbered[2]) || fallbackUnit;
    return { count, unit };
  }

  const unitOnly = singularUnit(s);
  if (unitOnly) {
    return { count: 1, unit: unitOnly };
  }

  return { count: 1, unit: fallbackUnit };
};

const addBillingDuration = (now, { count, unit }) => {
  const endDate = new Date(now);
  const n = Math.max(1, Number(count) || 1);
  if (unit === 'day') endDate.setDate(endDate.getDate() + n);
  else if (unit === 'week') endDate.setDate(endDate.getDate() + n * 7);
  else if (unit === 'year') endDate.setFullYear(endDate.getFullYear() + n);
  else endDate.setMonth(endDate.getMonth() + n);
  return endDate;
};

/**
 * Calculates the end date for a subscription based on period / pricing-option duration.
 */
const calculateEndDate = (now, period, fallbackPeriod = 'month') => {
  return addBillingDuration(now, parseBillingDuration(period, fallbackPeriod));
};

const durationInDays = ({ count, unit }) => {
  const n = Math.max(1, Number(count) || 1);
  if (unit === 'week') return n * 7;
  if (unit === 'month') return n * 30;
  if (unit === 'year') return n * 365;
  return n;
};

/**
 * Razorpay Plans API: daily period requires interval >= 7.
 * Shorter cycles cannot auto-debit via Razorpay subscriptions.
 */
const toRazorpayBilling = (raw, fallbackPeriod = 'month') => {
  const { count, unit } = parseBillingDuration(raw, fallbackPeriod);
  const days = durationInDays({ count, unit });

  if (unit === 'day' && count < 7) {
    return {
      period: RAZORPAY_PERIOD.day,
      interval: count,
      count,
      unit,
      unsupported: true,
      reason:
        'Razorpay does not allow auto-debit more often than every 7 days. Use 7 days / 1 week / 1 month, or set Billing Type to One Time for shorter plans.',
    };
  }

  if (unit === 'day') {
    return { period: 'daily', interval: count, count, unit, unsupported: false };
  }

  return {
    period: RAZORPAY_PERIOD[unit],
    interval: count,
    count,
    unit,
    unsupported: false,
    days,
  };
};

const resolveOptionDurationRaw = (pricingOption, plan) =>
  plan?.period || pricingOption?.duration || 'month';

const isRazorpayAutoDebitSupported = (raw, fallbackPeriod = 'month') =>
  !toRazorpayBilling(raw, fallbackPeriod).unsupported;

module.exports = {
  parseBillingDuration,
  addBillingDuration,
  calculateEndDate,
  toRazorpayBilling,
  resolveOptionDurationRaw,
  isRazorpayAutoDebitSupported,
};
