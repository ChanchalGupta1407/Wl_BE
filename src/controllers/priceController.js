const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const Subscription = require('../models/activeSubscription');
const User = require('../models/user');
const PromoCode = require('../models/promoCodes');

const getPrice = (entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time) => {
  let price = 0;
  const getDayOfWeek = (date) => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date(date).getDay()];
  };

  const calculateOpenHours = (start, end, open, close) => {
    const openTime = new Date(`1970-01-01T${open}`);
    const closeTime = new Date(`1970-01-01T${close}`);
    const bookingStartTime = new Date(`1970-01-01T${start}`);
    const bookingEndTime = new Date(`1970-01-01T${end}`);

    const effectiveStartTime = new Date(Math.max(openTime, bookingStartTime));
    const effectiveEndTime = new Date(Math.min(closeTime, bookingEndTime));

    if (effectiveEndTime <= effectiveStartTime) {
      return 0;
    }

    return (effectiveEndTime - effectiveStartTime) / (1000 * 60 * 60);
  };

  const calculateRate = (rawHours) => {
    const hours = Math.ceil(rawHours);
    if (hours <= 2) return hours * 149;
    if (hours < 6) return hours * 49;
    if (hours === 6) return 250;
    return 250 + ((hours - 6) * 49);
  };

  if (bookingType === 'weekly' || bookingType === 'monthly') {
    let totalOpenHours = 0;
    const currentDate = new Date(booking_start_date);
    const endDate = new Date(booking_end_date);

    while (currentDate <= endDate) {
      const dayOfWeek = getDayOfWeek(currentDate);
      const availability = entity.weeklyAvailability.get(dayOfWeek);

      if (availability && availability.status === 'Open') {
        totalOpenHours += calculateOpenHours(booking_start_time, booking_end_time, availability.open, availability.close);
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    price = entity.pricePerHour * totalOpenHours;
  } else {
    // Day Booking
    const dayOfWeek = getDayOfWeek(booking_start_date);
    const availability = entity.weeklyAvailability.get(dayOfWeek);
    if (availability && availability.status === 'Open') {
      const openHours = calculateOpenHours(booking_start_time, booking_end_time, availability.open, availability.close);
      price = calculateRate(openHours);
    }
  }
  return price;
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
    payableAmount = getPrice(entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time);
  }

  originalAmount = payableAmount;

  // Apply subscription discount
  const subscription = await Subscription.findOne({
    user: userId,
    status: 'active',
  });

  let hasActiveSubscription = false;
  if (subscription) {
    hasActiveSubscription = true;
    const plan = subscription.plan;
    const coverage = plan.coverage.find(c => c.entityType === entity.entity_type);
    if (coverage) {
      const discount = (payableAmount * coverage.discountPercentage) / 100;
      payableAmount -= discount;
    }
  }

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
