const ActiveSubscription = require('../models/activeSubscription');

/**
 * Calculates the standard rate based on hours.
 * 1-2 hours: 149/hr
 * 3-5 hours: 49/hr
 * 6 hours: 250 flat
 * > 6 hours: 250 + (hours-6)*49
 */
const calculateStandardPrice = (hours) => {
  if (hours <= 2) return hours * 149; // 1-2 hours: 149/hr (wait, existing logic say <3 is 149, let's verify)
  // Re-reading logic from controllers:
  // if (hours < 3) return hours * 149;
  // if (hours < 6) return hours * 49;
  // if (hours === 6) return 250;
  // return 250 + ((hours - 6) * 49);
  
  if (hours < 3) return hours * 149;
  if (hours < 6) return hours * 49;
  if (hours === 6) return 250;
  return 250 + ((hours - 6) * 49);
};

/**
 * Finds an active subscription that covers the given booking period.
 * Handles Timezone adjustments (IST) and Cancelled/Pending Cancellation status.
 */
const getActiveSubscriptionForBooking = async (userId, bookingStartFull, bookingEndFull) => {
  // Check for Active Subscription involving 'active' OR 'pending_cancellation' status
  const activeSubs = await ActiveSubscription.find({
    subscriber: userId,
    status: { $in: ['active', 'pending_cancellation'] },
  }).populate('plan');

  let activeSub = null;

  for (const sub of activeSubs) {
    if (!sub.plan) continue;

    const subStart = new Date(sub.startDate);
    const subEnd = new Date(sub.endDate);

    // For week, month, and year plans, align start to beginning of day and end to end of day.
    if (['week', 'month', 'year'].includes(sub.plan.period)) {
      subStart.setHours(0, 0, 0, 0);
      subEnd.setHours(23, 59, 59, 999);
    } else if (sub.plan.period === 'day') {
      // For day pass, allow retroactive booking for the purchase day
      subStart.setHours(0, 0, 0, 0);
    }

    // Create absolute timestamp for comparison, strictly adjusting for IST (UTC+5:30)
    // The input bookingStartFull/EndFull is derived from a date string (YYYY-MM-DD) and local time.
    // We need to SUBTRACT 5.5 hours to align "09:00 user time" to "03:30 system/sub time" if the system time is absolute.
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const bookingStartAbsolute = new Date(bookingStartFull.getTime() - IST_OFFSET_MS);
    const bookingEndAbsolute = new Date(bookingEndFull.getTime() - IST_OFFSET_MS);

    // Strict check: Execution must be fully within subscription period
    if (bookingStartAbsolute >= subStart && bookingEndAbsolute <= subEnd) {
      activeSub = sub;
      break;
    }
  }

  return activeSub;
};

/**
 * Calculates the final booking price considering subscriptions.
 */
const calculateFinalBookingPrice = async (userId, bookingType, bookingStartFull, bookingEndFull, durationHours, resultGuests) => {
  let finalAmount = 0;
  let paymentStatus = 'PENDING';
  let paymentId = null;
  
  const guests = resultGuests || 1;

  // 1. Get Base Price (as if no sub)
  let basePrice = 0;
  if (bookingType === 'Day') {
    basePrice = calculateStandardPrice(durationHours) * guests;
  } else if (bookingType === 'Weekly') {
    basePrice = 1250;
  } else if (bookingType === 'Monthly') {
    basePrice = 4500;
  }

  // 2. Check Subscription
  const activeSub = await getActiveSubscriptionForBooking(userId, bookingStartFull, bookingEndFull);
  
  if (activeSub && activeSub.plan) {
    if (activeSub.plan.period === 'day' || activeSub.plan.name.toLowerCase().includes('day pass')) {
      // Day Pass Logic
      let calculatedAmount = 0;
      for (let i = 1; i <= guests; i++) {
        if (i <= 2) {
          // Covered Person (First 2)
          if (durationHours > 6) {
             // Charge excess hours
             calculatedAmount += (durationHours - 6) * 49;
          }
          // <= 6 hours free
        } else {
          // Extra Person - Full Charge
          calculatedAmount += calculateStandardPrice(durationHours);
        }
      }
      finalAmount = calculatedAmount;
      if (finalAmount === 0) {
        paymentStatus = 'PAID';
        paymentId = `SUBSCRIPTION_${activeSub._id}`;
      }
    } else if (['week', 'month', 'year'].includes(activeSub.plan.period)) {
       // Full coverage
       finalAmount = 0;
       paymentStatus = 'PAID';
       paymentId = `SUBSCRIPTION_${activeSub._id}`;
    }
  } else {
    // No valid subscription -> Full Price
    finalAmount = basePrice;
  }

  return {
    finalAmount,
    basePrice, // useful for reference
    paymentStatus,
    paymentId,
    activeSubscription: activeSub
  };
};

module.exports = {
  calculateStandardPrice,
  getActiveSubscriptionForBooking,
  calculateFinalBookingPrice
};
