const { parseEndOfDayIST, parseDateTimeIST } = require('../utils/eventUtils');
const PromoCode = require('../models/promoCodes');

const normalizeBookedSeats = (bookedSeats) => {
  const parsedSeats = Number(bookedSeats);
  if (!Number.isFinite(parsedSeats) || parsedSeats < 1) {
    throw new Error('bookedSeats must be a positive number');
  }
  return parsedSeats;
};

const normalizeCouponCode = (couponCode) =>
  String(couponCode || '')
    .trim()
    .toUpperCase();

const parseDateOnly = (value) => parseEndOfDayIST(value);

const getGroupSeatPrice = (event, normalizedBookedSeats, ticketCategory) => {
  let baseSeatPrice = Number(event.price || 0);
  let offers = Array.isArray(event.groupingOffers) ? event.groupingOffers : [];
  
  // If ticketTiers are defined, use the selected tier
  if (Array.isArray(event.ticketTiers) && event.ticketTiers.length > 0) {
    const tier = ticketCategory 
      ? event.ticketTiers.find(t => t.categoryName === ticketCategory)
      : event.ticketTiers[0];
      
    if (tier) {
      baseSeatPrice = Number(tier.price || 0);
      offers = Array.isArray(tier.groupingOffers) ? tier.groupingOffers : [];
    }
  }

  if (event.visibility === 'invite_only') {
    return { seatPrice: baseSeatPrice, groupOfferPeople: null };
  }
  
  const applicableOffer = offers
    .filter((offer) => normalizedBookedSeats >= Number(offer.people || 0))
    .sort((a, b) => Number(b.people || 0) - Number(a.people || 0))[0];

  if (!applicableOffer) {
    return { seatPrice: baseSeatPrice, groupOfferPeople: null };
  }

  return {
    seatPrice: Number(applicableOffer.price || 0),
    groupOfferPeople: Number(applicableOffer.people || 0),
  };
};

const applyEventCoupon = async (event, subtotal, couponCode, options = {}) => {
  const normalizedCouponCode = normalizeCouponCode(couponCode);
  if (!normalizedCouponCode || subtotal <= 0) {
    return { couponCode: '', couponDiscount: 0 };
  }

  // Find promo code in DB
  const coupon = await PromoCode.findOne({
    code: normalizedCouponCode,
    event_id: event._id,
    is_active: true,
  }).session(options.session || null);

  if (!coupon) {
    throw new Error('Invalid or inactive coupon code');
  }

  if (coupon.valid_until && coupon.valid_until.getTime() < Date.now()) {
    throw new Error('Coupon has expired');
  }

  // Check max uses
  if (coupon.max_uses > 0 && coupon.current_uses >= coupon.max_uses) {
    throw new Error('Coupon has reached its maximum number of uses');
  }

  // Check per-user usage limit
  if (options.userId && coupon.special_promo_config?.one_time_per_user) {
    const hasUsed = coupon.used_by_users?.some(
      (u) => u.user_id && u.user_id.toString() === options.userId.toString(),
    );
    if (hasUsed) {
      throw new Error('You have already used this coupon code');
    }
  }

  let couponDiscount = 0;
  if (coupon.discount_type === 'percentage') {
    couponDiscount = Math.round((subtotal * Number(coupon.discount_value || 0)) / 100);
  } else {
    couponDiscount = Number(coupon.discount_value || 0);
  }

  return {
    couponCode: normalizedCouponCode,
    couponDiscount: Math.min(subtotal, Math.max(0, couponDiscount)),
    couponDetails: coupon,
  };
};

const calculateEventPrice = async (event, bookedSeats, options = {}) => {
  if (!event) {
    throw new Error('Event not found');
  }

  const normalizedBookedSeats = normalizeBookedSeats(bookedSeats);
  const pricingType = String(event.pricingType || 'Free');

  if (pricingType !== 'Paid') {
    return {
      bookedSeats: normalizedBookedSeats,
      seatPrice: 0,
      subtotal: 0,
      couponCode: '',
      couponDiscount: 0,
      couponDetails: null,
      amount: 0,
      groupOfferPeople: null,
    };
  }

  const { couponCode = '', session = null, userId = null, ticketCategory = null } = options;
  const groupPricing = getGroupSeatPrice(event, normalizedBookedSeats, ticketCategory);

  if (couponCode && groupPricing.groupOfferPeople !== null) {
    throw new Error('Promo codes cannot be combined with group discounts');
  }

  const subtotal = Math.max(0, groupPricing.seatPrice * normalizedBookedSeats);
  const coupon = await applyEventCoupon(event, subtotal, couponCode, { session, userId });
  const amount = Math.max(0, subtotal - coupon.couponDiscount);

  return {
    bookedSeats: normalizedBookedSeats,
    seatPrice: groupPricing.seatPrice,
    subtotal,
    couponCode: coupon.couponCode,
    couponDiscount: coupon.couponDiscount,
    couponDetails: coupon.couponDetails || null,
    amount,
    groupOfferPeople: groupPricing.groupOfferPeople,
  };
};

module.exports = {
  calculateEventPrice,
  normalizeBookedSeats,
};
