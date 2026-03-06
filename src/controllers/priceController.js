const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const Subscription = require('../models/activeSubscription');
const User = require('../models/user');
const PromoCode = require('../models/promoCodes');
const { calculateFinalBookingPrice, getActiveSubscriptionForBooking } = require('../services/pricingService');

const getPrice = (entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time) => {
  // Deprecated: Logic moved to PricingService
  return 0;
};

exports.calculateBookingPrice = asyncErrorHandler(async (req, res) => {
  const { entityId, bookingType, duration, userId, isExtension, starts_at, ends_at, promo_code, no_of_guests } = req.body;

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

  if (isExtension) {
    const pricePerHour = entity.pricePerHour || 150;
    const ratio = pricePerHour / 150;
    const extensionBasePrice = Math.round(Math.ceil(duration) * 49 * ratio);

    // Check if extension is covered by an active subscription
    const activeSub = await getActiveSubscriptionForBooking(userId, startsAt, endsAt);

    if (activeSub && activeSub.plan) {
      if (['week', 'month', 'year'].includes(activeSub.plan.period)) {
        // Full coverage — extension is free
        payableAmount = 0;
      } else if (activeSub.plan.period === 'day' || activeSub.plan.name.toLowerCase().includes('day pass')) {
        // Day pass: calculate total booking hours (start to new end)
        const totalBookingHours = Math.ceil((endsAt - startsAt) / (1000 * 60 * 60));
        const guests = no_of_guests || 1;
        let calculatedAmount = 0;
        for (let i = 1; i <= guests; i++) {
          if (i <= 2) {
            if (totalBookingHours > 6) {
              calculatedAmount += (totalBookingHours - 6) * 49;
            }
          } else {
            calculatedAmount += extensionBasePrice;
          }
        }
        payableAmount = calculatedAmount;
      } else {
        payableAmount = extensionBasePrice;
      }
      pricingResult = { activeSubscription: activeSub };
    } else {
      payableAmount = extensionBasePrice;
    }

    originalAmount = extensionBasePrice;
  } else {
    // Duration from timestamps
    const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);

    // Calculate DiffDays for multi-day multiplier
    const toDateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const sDate = toDateOnly(startsAt);
    const eDate = toDateOnly(endsAt);
    const diffDays = Math.round((eDate - sDate) / (24 * 60 * 60 * 1000)) + 1;

    // Call PricingService
    pricingResult = await calculateFinalBookingPrice(
      userId,
      bookingType,
      startsAt,
      endsAt,
      durationHours,
      no_of_guests
    );

    payableAmount = pricingResult.finalAmount;
    let baseAmount = pricingResult.basePrice;

    // Apply multiplier for multi-day 'Day' bookings to match booking.js logic
    if (bookingType === 'Day' && diffDays > 1) {
      payableAmount = payableAmount * diffDays;
      baseAmount = baseAmount * diffDays;
    }

    // Set originalAmount (base price before discounts)
    originalAmount = baseAmount;
  }

  if (isExtension && !originalAmount) {
    originalAmount = payableAmount;
  }

  // Derive hasActiveSubscription from pricingResult (if available)
  // For extensions, we might not have pricingResult, so default to false or check separately if needed.
  // However, extensions usually imply an active booking, but not necessarily a subscription that covers it 
  // (unless the original booking was covered). 
  // For now, to fix the specific error, we'll default to false if not present.
  const hasActiveSubscription = typeof pricingResult !== 'undefined' && pricingResult.activeSubscription ? true : false;

  // Promo code handling
  let promoApplied = null;
  let promoError = null;
  let promoDiscount = 0;

  if (promo_code) {
    // Find promo code (global first, then entity-specific)
    const query = {
      code: String(promo_code).toUpperCase().trim(),
      is_active: true,
    };

    let promo = await PromoCode.findOne({ ...query, is_global: true });
    if (!promo) {
      promo = await PromoCode.findOne({ ...query, entity_id: entityId, is_global: false });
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
      // Check special promo restrictions
      if (promo.special_promo_config?.is_special) {
        // Check role
        if (user.role !== 'professional') {
          promoError = 'This promo code is only available for professional users';
        } else if (hasActiveSubscription) {
          promoError = 'This promo code cannot be used with an active subscription';
        } else if (promo.special_promo_config?.one_time_per_user) {
          const hasUsed = promo.used_by_users?.some(
            (usage) => usage.user_id.toString() === userId.toString()
          );
          if (hasUsed) {
            promoError = 'You have already used this promo code';
          }
        }

        // Check booking constraints
        if (!promoError && promo.special_promo_config?.max_booking_hours && duration > promo.special_promo_config.max_booking_hours) {
          promoError = `This promo code is only valid for bookings up to ${promo.special_promo_config.max_booking_hours} hours`;
        }

        if (!promoError && promo.special_promo_config?.max_guests && no_of_guests && no_of_guests > promo.special_promo_config.max_guests) {
          promoError = `This promo code is only valid for up to ${promo.special_promo_config.max_guests} guests`;
        }
      }

      // Apply discount if no errors
      if (!promoError) {
        if (promo.discount_type === 'free_hours') {
          // Free booking for ISTART-type promos
          promoDiscount = payableAmount;
          payableAmount = 0;
        } else if (promo.discount_type === 'percentage') {
          promoDiscount = Math.round((payableAmount * promo.discount_value) / 100);
          payableAmount -= promoDiscount;
        } else if (promo.discount_type === 'fixed_amount') {
          promoDiscount = Math.min(promo.discount_value, payableAmount);
          payableAmount -= promoDiscount;
        }

        promoApplied = {
          promo_id: promo._id,
          promo_code: promo.code,
          promo_type: promo.discount_type,
          discount_amount: promoDiscount,
        };
      }
    }
  }

  // Build subscriptionInfo for the frontend
  let subscriptionInfo = null;
  const activeSub = pricingResult?.activeSubscription;

  if (activeSub && activeSub.plan) {
    const plan = activeSub.plan;
    const period = plan.period;
    const finalPayable = Math.round(Math.max(0, payableAmount));
    const savedAmount = Math.max(0, Math.round(originalAmount) - finalPayable);

    subscriptionInfo = {
      isActive: true,
      planName: plan.name,
      planPeriod: period,
      endDate: activeSub.endDate,
    };

    if (period === 'day' || plan.name.toLowerCase().includes('day pass')) {
      const guests = no_of_guests || 1;
      const coveredGuests = Math.min(guests, 2);
      const totalBookingHours = Math.ceil(duration);

      subscriptionInfo.coverageType = 'day_pass';
      subscriptionInfo.freeHoursPerGuest = 6;
      subscriptionInfo.coveredGuests = coveredGuests;
      subscriptionInfo.totalGuests = guests;
      subscriptionInfo.excessHoursCharged = Math.max(0, totalBookingHours - 6);
      subscriptionInfo.savedAmount = savedAmount;
    } else {
      // week / month / year — full coverage
      subscriptionInfo.coverageType = 'full';
      subscriptionInfo.savedAmount = savedAmount;
    }
  }

  success(res, 200, 'Price calculated successfully', {
    payableAmount: Math.round(Math.max(0, payableAmount)),
    originalAmount: Math.round(originalAmount),
    promoApplied,
    promoError,
    promoDiscount,
    subscriptionInfo,
  });
});
