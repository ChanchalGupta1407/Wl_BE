const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const Subscription = require('../models/activeSubscription');
const User = require('../models/user');
const PromoCode = require('../models/promoCodes');
const { calculateFinalBookingPrice } = require('../services/pricingService');

const getPrice = (entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time) => {
  // Deprecated: Logic moved to PricingService
  return 0;
};

exports.calculateBookingPrice = asyncErrorHandler(async (req, res) => {
  const { entityId, bookingType, duration, userId, isExtension, booking_start_date, booking_end_date, booking_start_time, booking_end_time, promo_code, no_of_guests } = req.body;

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

  let payableAmount;
  let originalAmount;

  if (isExtension) {
    const pricePerHour = entity.pricePerHour || 150;
    const ratio = pricePerHour / 150;
    payableAmount = Math.round(duration * 49 * ratio);
  } else {
    // Calculate duration in hours based on time slots (consistent with booking.js)
    const startMin = Number(booking_start_time.split(':')[0]) * 60 + Number(booking_start_time.split(':')[1]);
    const endMin = Number(booking_end_time.split(':')[0]) * 60 + Number(booking_end_time.split(':')[1]);
    const durationHours = (endMin - startMin) / 60;

    // Construct dates for subscription check
    const startDate = new Date(booking_start_date);
    const endDate = new Date(booking_end_date);
    
    // Calculate DiffDays for multi-day multiplier
    const toDateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const sDate = toDateOnly(startDate);
    const eDate = toDateOnly(endDate);
    const diffDays = Math.round((eDate - sDate) / (24 * 60 * 60 * 1000)) + 1;

    const bookingStartFull = new Date(sDate.getTime() + startMin * 60000);
    const bookingEndFull = new Date(eDate.getTime() + endMin * 60000);

    // Call PricingService
    const pricingResult = await calculateFinalBookingPrice(
      userId,
      bookingType,
      bookingStartFull,
      bookingEndFull,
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

  success(res, 200, 'Price calculated successfully', {
    payableAmount: Math.max(0, payableAmount),
    originalAmount,
    promoApplied,
    promoError,
    promoDiscount,
  });
});
