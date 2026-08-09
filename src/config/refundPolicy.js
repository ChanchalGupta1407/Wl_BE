/**
 * Refund Policy Configuration
 *
 * Defines tier-based refund percentages based on how many hours before
 * the booking start time the cancellation is made.
 *
 * Tiers are evaluated in order — the first matching tier is used.
 * Each tier has:
 *   - minHoursBefore: minimum hours before booking start
 *   - maxHoursBefore: maximum hours before booking start (Infinity for no upper limit)
 *   - refundPercentage: percentage of the paid amount to refund (0-100)
 *   - label: human-readable description
 *
 * To modify the refund policy, simply edit the tiers array below.
 */

const REFUND_POLICY = {
  // Whether refunds are enabled at all
  enabled: true,

  // Tier-based refund percentages (evaluated in order, first match wins)
  tiers: [
    {
      minHoursBefore: 24,
      maxHoursBefore: Infinity,
      refundPercentage: 100,
      label: 'Full refund (24+ hours before booking)',
    },
    {
      minHoursBefore: 12,
      maxHoursBefore: 24,
      refundPercentage: 75,
      label: '75% refund (12-24 hours before booking)',
    },
    {
      minHoursBefore: 6,
      maxHoursBefore: 12,
      refundPercentage: 50,
      label: '50% refund (6-12 hours before booking)',
    },
    {
      minHoursBefore: 2,
      maxHoursBefore: 6,
      refundPercentage: 25,
      label: '25% refund (2-6 hours before booking)',
    },
    {
      minHoursBefore: 0,
      maxHoursBefore: 2,
      refundPercentage: 0,
      label: 'No refund (less than 2 hours before booking)',
    },
  ],

  // Refund for bookings that have already started or passed
  pastBookingRefundPercentage: 0,
};

/**
 * Calculate the refund percentage for a booking based on hours before start.
 * @param {Date} startsAt - The booking start timestamp (full Date object)
 * @returns {{ refundPercentage: number, label: string, hoursBefore: number }}
 */
function getRefundPercentage(startsAt) {
  if (!REFUND_POLICY.enabled) {
    return { refundPercentage: 0, label: 'Refunds are disabled', hoursBefore: 0 };
  }

  const now = new Date();
  const bookingStart = new Date(startsAt);

  const hoursBefore = (bookingStart.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (hoursBefore <= 0) {
    return {
      refundPercentage: REFUND_POLICY.pastBookingRefundPercentage,
      label: 'Booking has already started or passed',
      hoursBefore: Math.round(hoursBefore * 100) / 100,
    };
  }

  for (const tier of REFUND_POLICY.tiers) {
    if (hoursBefore >= tier.minHoursBefore && hoursBefore < tier.maxHoursBefore) {
      return {
        refundPercentage: tier.refundPercentage,
        label: tier.label,
        hoursBefore: Math.round(hoursBefore * 100) / 100,
      };
    }
  }

  // Fallback: no refund
  return { refundPercentage: 0, label: 'No applicable refund tier', hoursBefore };
}

/**
 * Credits and payment-method refunds are deliberately the same amount.
 *
 * There used to be a separate CREDIT_REFUND_TIERS table here that mapped the
 * *amount paid* to a flat credit figure (₹100-250 paid → ₹100 credits, and so
 * on), bypassing refundPercentage entirely. It under-refunded early
 * cancellations (a ₹149 booking cancelled 25h out is a 100% refund but paid
 * only ₹100) and over-refunded late ones (a ₹1000 booking cancelled 3h out is
 * a ₹250 entitlement but paid ₹300). The tier a user lands in is now decided
 * solely by getRefundPercentage above, whichever payout channel they pick.
 */

module.exports = { REFUND_POLICY, getRefundPercentage };
