const ActiveSubscription = require('../models/activeSubscription');
const PromoCode = require('../models/promoCodes');
const Entity = require('../models/entity');
const { calculateValidHours } = require('../utils/availabilityUtils');
const { isEligibleForFirstBookingFree } = require('./firstBookingService');
const { getQuotaForPlan: resolvePlanQuota } = require('./planRulesService');

/**
 * Calculates the standard rate based on hours.
 * 1-2 hours: 149/hr
 * 3-5 hours: 49/hr
 * 6 hours: 250 flat
 * > 6 hours: 250 + (hours-6)*49
 */
const calculateStandardPrice = (hours, pricePerHour = 150) => {
  const payableHours = Math.ceil(hours);
  // Special pricing overrides
  if (pricePerHour !== 150) {
    return payableHours * pricePerHour;
  }
  if (payableHours < 3) return payableHours * 149;
  if (payableHours < 6) return payableHours * 49;
  if (payableHours === 6) return 250;
  return 250 + (payableHours - 6) * 49;
};

/**
 * Returns the subscription hour quota for a plan (admin config or period default).
 */
const getQuotaForPlan = (planOrPeriod) => resolvePlanQuota(planOrPeriod);

/**
 * Finds an active subscription that covers the given booking period.
 * Handles Timezone adjustments (IST) and Cancelled/Pending Cancellation status.
 */
const getActiveSubscriptionForBooking = async (
  userId,
  bookingStartFull,
  bookingEndFull,
  entityCity,
) => {
  // Check for Active Subscription involving 'active' OR 'pending_cancellation' status
  // Sort by earliest expiration first, then newest creation
  const activeSubs = await ActiveSubscription.find({
    subscriber: userId,
    status: { $in: ['active', 'pending_cancellation'] },
  })
    .populate('plan')
    .sort({ createdAt: -1, endDate: 1 });

  let activeSub = null;
  let exhaustedButValidSub = null;

  for (const sub of activeSubs) {
    if (!sub.plan) continue;

    // Check city lock
    if (sub.cityLock && entityCity && sub.cityLock.toLowerCase() !== entityCity.toLowerCase()) {
      continue; // Skip this subscription as it's locked to another city
    }

    const subStart = sub.startDate ? new Date(sub.startDate) : new Date(0);
    // If endDate is missing, treat it as far future (infinity)
    const subEnd = sub.endDate ? new Date(sub.endDate) : new Date('9999-12-31T23:59:59.999Z');

    // For week, month, and year plans, align start to beginning of day and end to end of day.
    if (['week', 'month', 'year'].includes(sub.plan.period)) {
      subStart.setHours(0, 0, 0, 0);
      subEnd.setHours(23, 59, 59, 999);
    } else if (sub.plan.period === 'day') {
      // For day pass, allow retroactive booking for the purchase day
      subStart.setHours(0, 0, 0, 0);
    }

    // Create absolute timestamp for comparison
    // Dates are globally strictly executed in UTC via our new Node.js config
    const bookingStartAbsolute = new Date(bookingStartFull.getTime());
    const bookingEndAbsolute = new Date(bookingEndFull.getTime());

    // Strict check: Execution must be fully within subscription period
    if (bookingStartAbsolute >= subStart && bookingEndAbsolute <= subEnd) {
      const quota = getQuotaForPlan(sub.plan);
      if (quota) {
        const remainingHours = Math.max(0, quota.maxHours - (sub.usedHours || 0));
        if (remainingHours > 0) {
          activeSub = sub;
          break; // Found earliest expiring valid subscription with quota remaining
        } else if (!exhaustedButValidSub) {
          // Keep the first matching exhausted subscription as a fallback
          exhaustedButValidSub = sub;
        }
      } else {
        // Plans without a specific hour quota (like assumed unlimited)
        activeSub = sub;
        break;
      }
    }
  }

  return activeSub || exhaustedButValidSub;
};

/**
 * Calculates the final booking price considering subscriptions with hour quotas.
 *
 * Business Rules:
 * - All plans: max 2 covered guests. Guests 3+ pay full standard rate.
 * - Day pass: 6 hrs quota per billing period
 * - Weekly: 30 hrs quota per billing period
 * - Monthly: 120 hrs quota per billing period
 * - Excess hours beyond quota use calculateStandardPrice
 * - For Weekly/Monthly: only count hours on open days (weeklyAvailability)
 *
 * @param {Object} options
 * @param {string} options.userId
 * @param {string} options.bookingType - 'Day', 'Weekly', or 'Monthly'
 * @param {Date} options.bookingStartFull
 * @param {Date} options.bookingEndFull
 * @param {number} options.durationHours - Raw duration (start to end in hours, single day)
 * @param {number} options.resultGuests
 * @param {Map|Object} [options.weeklyAvailability] - Entity's weekly schedule
 * @param {string} [options.promoCode] - Promo code to apply
 * @param {string} [options.entityId] - The entity ID to check local promo codes
 * @param {string} [options.entityCity] - The city of the entity for cityLock validation
 */
const calculateFinalBookingPrice = async (
  userId,
  bookingType,
  bookingStartFull,
  bookingEndFull,
  durationHours,
  resultGuests,
  weeklyAvailability,
  promoCode,
  entityId,
  entityCity,
) => {
  let finalAmount = 0;
  let paymentStatus = 'PENDING';
  let paymentId = null;

  const guests = resultGuests || 1;

  // Fetch entity to check for special pricing
  let entityPricePerHour = 150;
  if (entityId) {
    const entity = await Entity.findById(entityId).select('pricePerHour');
    if (entity && entity.pricePerHour !== undefined) {
      entityPricePerHour = entity.pricePerHour;
    }
  }

  const isSpecialPrice = entityPricePerHour !== 150;

  // For Weekly/Monthly, compute actual valid hours (only open days)
  let effectiveHours = durationHours;
  if ((bookingType === 'Weekly' || bookingType === 'Monthly') && weeklyAvailability) {
    effectiveHours = calculateValidHours(
      bookingStartFull,
      bookingEndFull,
      weeklyAvailability,
      durationHours,
    );
  }
  const payableHours = Math.ceil(effectiveHours);

  // 1. Get Base Price (as if no subscription)
  let basePrice = 0;
  if (bookingType === 'Day') {
    basePrice = calculateStandardPrice(durationHours, entityPricePerHour) * guests;
  } else if (bookingType === 'Weekly') {
    basePrice = (isSpecialPrice ? calculateStandardPrice(effectiveHours, entityPricePerHour) : 1250) * guests;
  } else if (bookingType === 'Monthly') {
    basePrice = (isSpecialPrice ? calculateStandardPrice(effectiveHours, entityPricePerHour) : 4500) * guests;
  }

  // 2. Check Subscription
  let activeSub = null;
  if (!isSpecialPrice) {
    activeSub = await getActiveSubscriptionForBooking(
      userId,
      bookingStartFull,
      bookingEndFull,
      entityCity,
    );
  }

  // Default return values for quota tracking
  let hoursToDebit = 0;
  let remainingHours = 0;
  let totalQuotaHours = 0;
  let usedHours = 0;

  if (activeSub && activeSub.plan) {
    const quota = getQuotaForPlan(activeSub.plan);

    if (quota) {
      totalQuotaHours = quota.maxHours;
      usedHours = activeSub.usedHours || 0;
      remainingHours = Math.max(0, totalQuotaHours - usedHours);
      const maxCoveredGuests = quota.maxCoveredGuests;

      // Calculate covered guests (first 2) and extra guests (3+)
      const coveredGuests = Math.min(guests, maxCoveredGuests);
      const extraGuests = Math.max(0, guests - maxCoveredGuests);

      // Hours that the subscription can cover for this booking
      const freeHours = Math.min(payableHours, remainingHours);
      const excessHours = Math.max(0, payableHours - remainingHours);

      // Cost for covered guests
      let coveredGuestCost = 0;
      if (excessHours > 0) {
        // Covered guests pay standard rate for excess hours only
        coveredGuestCost = calculateStandardPrice(excessHours) * coveredGuests;
      }
      // Free hours cost nothing for covered guests

      // Cost for extra guests (full standard rate, no subscription benefit)
      const extraGuestCost =
        extraGuests > 0 ? calculateStandardPrice(durationHours) * extraGuests : 0;

      finalAmount = coveredGuestCost + extraGuestCost;
      hoursToDebit = freeHours; // Only debit hours that are actually used for free

      if (finalAmount === 0) {
        paymentStatus = 'PAID';
        paymentId = `SUBSCRIPTION_${activeSub._id}`;
      }
    } else {
      // Unknown plan period (e.g. 'year' — skip for now), full price
      finalAmount = basePrice;
    }
  } else {
    // No valid subscription -> Full Price
    finalAmount = basePrice;
  }

  // 3. Handle Promo Code (Only if no active subscription covering the booking or if promo allows it)
  let promoApplied = null;
  let promoError = null;
  let promoDiscount = 0;

  const applyPromoDiscount = (promo) => {
    if (promo.discount_type === 'free_hours') {
      promoDiscount = finalAmount;
      finalAmount = 0;
    } else if (promo.discount_type === 'percentage') {
      promoDiscount = Math.round((finalAmount * promo.discount_value) / 100);
      finalAmount -= promoDiscount;
    } else if (promo.discount_type === 'fixed_amount') {
      promoDiscount = Math.min(promo.discount_value, finalAmount);
      finalAmount -= promoDiscount;
    }

    promoApplied = {
      promo_id: promo._id,
      promo_code: promo.code,
      promo_type: promo.discount_type,
      discount_amount: promoDiscount,
      promo_obj: promo,
      first_booking_auto: !!promo.special_promo_config?.first_booking_only,
    };
  };

  if (promoCode) {
    const promoQuery = {
      code: String(promoCode).toUpperCase().trim(),
      is_active: true,
    };

    let promo = await PromoCode.findOne({ ...promoQuery, is_global: true });
    if (!promo && entityId) {
      promo = await PromoCode.findOne({
        ...promoQuery,
        entity_id: entityId,
        is_global: { $ne: true },
      });
    }

    if (!promo) {
      promoError = 'Promo code not found';
    } else if (!promo.apply_to_bookings) {
      promoError = 'This promo code is not applicable to bookings';
    } else if (promo.valid_until && promo.valid_until < new Date()) {
      promoError = 'Promo code has expired';
    } else if (promo.max_uses > 0 && promo.current_uses >= promo.max_uses) {
      promoError = 'Promo code has reached its usage limit';
    } else {
      const specialConfig = promo.special_promo_config || {};

      if (specialConfig.first_booking_only) {
        const eligible = await isEligibleForFirstBookingFree(userId);
        if (!eligible) {
          promoError = 'This offer is only valid for your first booking';
        }
      }

      if (!promoError && specialConfig.one_time_per_user) {
        const hasUsed = promo.used_by_users?.some(
          (usage) => usage.user_id.toString() === userId.toString(),
        );
        if (hasUsed) {
          promoError = 'You have already used this promo code';
        }
      }

      if (!promoError && specialConfig.is_special && activeSub) {
        promoError = 'This promo code cannot be used with an active subscription';
      }

      if (
        !promoError &&
        specialConfig.max_booking_hours &&
        durationHours > specialConfig.max_booking_hours
      ) {
        promoError = `This promo code is only valid for bookings up to ${specialConfig.max_booking_hours} hours`;
      }

      if (
        !promoError &&
        specialConfig.max_guests &&
        guests &&
        guests > specialConfig.max_guests
      ) {
        promoError = `This promo code is only valid for up to ${specialConfig.max_guests} guests`;
      }

      if (!promoError) {
        applyPromoDiscount(promo);
      }
    }
  }

  // Final check: if price drops to 0 via promo (and not already paid by sub)
  if (finalAmount === 0 && paymentStatus !== 'PAID') {
    paymentStatus = 'PAID';
    paymentId = promoApplied ? 'PROMO_FREE' : 'FREE';
  }

  return {
    finalAmount,
    basePrice,
    paymentStatus,
    paymentId,
    activeSubscription: activeSub,
    // Quota tracking
    hoursToDebit,
    remainingHours,
    totalQuotaHours,
    usedHours,
    // Promo Info
    promoApplied,
    promoError,
    promoDiscount,
    payableHours,
  };
};

const { calculateMaxSpendCreditsEarned } = require('../config/creditConfig');

/**
 * Preview credits earned from eligible cash spend (up to max 20% cashback → credits).
 * Actual credits use a random 1–20% rate when the booking/order completes.
 */
const calculatePointsEarned = async (_userId, realMoneyPaid, _durationHours, _excludeBookingId = null) => {
  return calculateMaxSpendCreditsEarned(realMoneyPaid);
};

module.exports = {
  calculateStandardPrice,
  getQuotaForPlan,
  getActiveSubscriptionForBooking,
  calculateFinalBookingPrice,
  calculatePointsEarned,
};
