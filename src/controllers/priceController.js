const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const Subscription = require('../models/activeSubscription');
const User = require('../models/user');
const PromoCode = require('../models/promoCodes');
const {
  calculateFinalBookingPrice,
  getActiveSubscriptionForBooking,
  calculatePointsEarned,
} = require('../services/pricingService');
const { isEligibleForFirstBookingFree } = require('../services/firstBookingService');
const { hasPlanCapability } = require('../services/planRulesService');
const {
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
  maxCreditsRedeemableForAmount,
  calculateMaxSpendCashbackInr,
} = require('../config/creditConfig');
const { buildPublicCreditConfig } = require('./creditConfigController');

const getPrice = (
  entity,
  bookingType,
  duration,
  booking_start_date,
  booking_end_date,
  booking_start_time,
  booking_end_time,
) => {
  // Deprecated: Logic moved to PricingService
  return 0;
};

exports.calculateBookingPrice = asyncErrorHandler(async (req, res) => {
  const {
    entityId,
    bookingType,
    duration,
    userId,
    isExtension,
    starts_at,
    ends_at,
    promo_code,
    no_of_guests,
    pointsToRedeem = 0,
  } = req.body;

  if (!entityId || !bookingType || !duration || !userId) {
    return error(res, 400, 'Missing required fields: entityId, bookingType, duration, userId');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  // Parse unified timestamps
  const startsAt = new Date(starts_at);
  const endsAt = new Date(ends_at);

  let payableAmount;
  let originalAmount;
  let pricingResult;

  // Duration from timestamps (for extensions, the frontend passes the extra hours as duration)
  const durationHours = isExtension ? Number(duration) : (endsAt - startsAt) / (1000 * 60 * 60);

  // Calculate DiffDays for multi-day multiplier
  const toDateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const sDate = toDateOnly(startsAt);
  const eDate = toDateOnly(endsAt);
  const diffDays = Math.round((eDate - sDate) / (24 * 60 * 60 * 1000)) + 1;

  // For extensions, the base price calculation is proportional to the entity's hour price vs standard 150
  // However, PricingService has the standard logic. We'll pass it to PricingService,
  // and manually adjust the base if it's an extension.
  pricingResult = await calculateFinalBookingPrice(
    userId,
    bookingType,
    startsAt,
    endsAt,
    durationHours,
    no_of_guests,
    entity.weeklyAvailability,
    promo_code,
    entityId,
  );

  payableAmount = pricingResult.finalAmount;
  let baseAmount = pricingResult.basePrice;

  // Apply multiplier for multi-day 'Day' bookings to match booking.js logic
  if (bookingType === 'Day' && diffDays > 1) {
    payableAmount = payableAmount * diffDays;
    baseAmount = baseAmount * diffDays;
  }

  // Adjust for extensions if needed (maintains previous ratio calculation)
  // Warning: Extensions are often calculated differently (e.g., entity.pricePerHour vs 150).
  // If the standard calculation is fine, we just use it.
  if (isExtension) {
    const pricePerHour = entity.pricePerHour !== undefined && entity.pricePerHour !== null ? entity.pricePerHour : 150;
    const isSpecialPrice = pricePerHour !== 150;

    if (isSpecialPrice) {
      baseAmount = Math.ceil(durationHours) * pricePerHour;
    } else {
      const ratio = pricePerHour / 150;
      // Override base Amount for extension display
      baseAmount = Math.round(Math.ceil(durationHours) * 49 * ratio);
    }

    // If not covered by subscription, update payable
    if (pricingResult.finalAmount > 0) {
      payableAmount = baseAmount * (no_of_guests || 1);
    }
  }

  // Set originalAmount (base price before discounts)
  originalAmount = baseAmount;

  if (isExtension && !originalAmount) {
    originalAmount = payableAmount;
  }

  // Derive hasActiveSubscription from pricingResult (if available)
  const hasActiveSubscription =
    typeof pricingResult !== 'undefined' && pricingResult.activeSubscription ? true : false;

  // Promo info comes from PricingService
  const promoApplied = pricingResult?.promoApplied || null;
  const promoError = pricingResult?.promoError || null;
  const promoDiscount = pricingResult?.promoDiscount || 0;

  // Build subscriptionInfo for the frontend
  let subscriptionInfo = null;
  const activeSub = pricingResult?.activeSubscription;

  if (activeSub && activeSub.plan) {
    const plan = activeSub.plan;
    const period = plan.period;
    const finalPayable = Math.round(Math.max(0, payableAmount));
    const savedAmount = Math.max(0, Math.round(originalAmount) - finalPayable);

    const guests = no_of_guests || 1;
    const coveredGuests = Math.min(guests, 2);
    // Use duration from req.body or calculate from timestamps
    const totalBookingHours = Math.ceil(duration || (endsAt - startsAt) / (1000 * 60 * 60));

    subscriptionInfo = {
      isActive: true,
      planName: plan.name,
      planPeriod: period,
      endDate: activeSub.endDate,

      // Quota tracking
      totalQuotaHours: pricingResult.totalQuotaHours || 0,
      usedHours: pricingResult.usedHours || 0,
      remainingHours: pricingResult.remainingHours || 0,
      hoursToDebit: pricingResult.hoursToDebit || 0,

      // Guest and hour details
      coveredGuests: coveredGuests,
      totalGuests: guests,
      excessHoursCharged: Math.max(0, totalBookingHours - (pricingResult.remainingHours || 0)),
      savedAmount: savedAmount,

      // Food ordering rule from subscription plan
      waiveMandatoryFood: hasPlanCapability(plan, 'waiveMandatoryFood'),
      isFoodOrderingMandatory: !hasPlanCapability(plan, 'waiveMandatoryFood'),
    };
  }

  // Cash payable after promo/subscription, before credit redemption
  const payableAmountBeforeCredits = Math.round(Math.max(0, payableAmount));

  const requestedCredits = Math.max(0, Number(pointsToRedeem) || 0);
  const creditsRedeemed = calculateCreditsToRedeem(requestedCredits, payableAmountBeforeCredits);
  const redeemPointsValueInINR = calculateRedeemValueInr(creditsRedeemed, payableAmountBeforeCredits);
  const finalPayable = Math.max(
    0,
    Math.round((payableAmountBeforeCredits - redeemPointsValueInINR) * 100) / 100,
  );

  const pointsEarned = await calculatePointsEarned(userId, finalPayable, durationHours);
  const cashbackInr = calculateMaxSpendCashbackInr(finalPayable);
  const firstBookingEligible = await isEligibleForFirstBookingFree(userId);

  success(res, 200, 'Price calculated successfully', {
    payableAmount: finalPayable,
    payableAmountBeforeCredits,
    originalAmount: Math.round(originalAmount),
    payableHours: pricingResult?.payableHours ?? Math.ceil(durationHours),
    promoApplied,
    promoError,
    promoDiscount,
    subscriptionInfo,
    pointsEarned,
    cashbackInr,
    firstBookingEligible,
    creditsRedeemed,
    redeemPointsValueInINR,
    maxCreditsRedeemable: maxCreditsRedeemableForAmount(payableAmountBeforeCredits),
    creditConfig: buildPublicCreditConfig(),
  });
});
