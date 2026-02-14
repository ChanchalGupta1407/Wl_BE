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
 * @param {Date} bookingStartDate - The booking start date
 * @param {string} bookingStartTime - The booking start time (HH:mm format)
 * @returns {{ refundPercentage: number, label: string, hoursBefore: number }}
 */
function getRefundPercentage(bookingStartDate, bookingStartTime) {
  if (!REFUND_POLICY.enabled) {
    return { refundPercentage: 0, label: 'Refunds are disabled', hoursBefore: 0 };
  }

  const now = new Date();
  const [hours, minutes] = bookingStartTime.split(':').map(Number);
  const bookingStart = new Date(bookingStartDate);
  bookingStart.setHours(hours, minutes, 0, 0);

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
 * Credit Refund Tiers
 * 
 * When a user chooses "credits" as the refund type, instead of returning
 * the full refund amount, we return a fixed credit amount based on the
 * total amount paid. This is configurable.
 * 
 * Each tier has:
 *   - minAmount: minimum paid amount (inclusive)
 *   - maxAmount: maximum paid amount (exclusive, Infinity for no upper limit)
 *   - creditAmount: fixed credit amount to grant
 *   - label: human-readable description
 */
const CREDIT_REFUND_TIERS = [
  { minAmount: 1, maxAmount: 100, creditAmount: 50, label: '₹50 credits (₹1-100 booking)' },
  { minAmount: 100, maxAmount: 250, creditAmount: 100, label: '₹100 credits (₹100-250 booking)' },
  { minAmount: 250, maxAmount: 500, creditAmount: 150, label: '₹150 credits (₹250-500 booking)' },
  { minAmount: 500, maxAmount: 1000, creditAmount: 300, label: '₹300 credits (₹500-1000 booking)' },
  { minAmount: 1000, maxAmount: 2500, creditAmount: 600, label: '₹600 credits (₹1000-2500 booking)' },
  { minAmount: 2500, maxAmount: Infinity, creditAmount: 1000, label: '₹1000 credits (₹2500+ booking)' },
];

/**
 * Get the credit refund amount for a given total paid amount.
 * @param {number} totalPaidAmount - The total amount paid for the booking
 * @returns {{ creditAmount: number, label: string }}
 */
function getCreditRefundAmount(totalPaidAmount) {
  if (totalPaidAmount <= 0) {
    return { creditAmount: 0, label: 'No paid amount eligible for refund' };
  }
  
  for (const tier of CREDIT_REFUND_TIERS) {
    if (totalPaidAmount >= tier.minAmount && totalPaidAmount < tier.maxAmount) {
      return { creditAmount: tier.creditAmount, label: tier.label };
    }
  }
  // Fallback
  return { creditAmount: 0, label: 'No applicable credit tier' };
}

module.exports = { REFUND_POLICY, getRefundPercentage, CREDIT_REFUND_TIERS, getCreditRefundAmount };
