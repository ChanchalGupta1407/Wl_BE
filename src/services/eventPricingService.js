const { parseEndOfDayIST, parseDateTimeIST } = require('../utils/eventUtils');
const PromoCode = require('../models/promoCodes');
const subscriptionService = require('./subscriptionService');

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

/**
 * Collapses a category name for comparison: trims, lowercases, and flattens separators and
 * runs of whitespace. Exact string matching let 'VIP' / 'vip' / 'VIP ' all miss the tier and
 * silently fall back to the legacy event.price.
 */
const normalizeCategoryName = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[._\-/]+/g, ' ')
    .replace(/\s+/g, ' ');

/**
 * Resolves which ticket tier a request refers to.
 *
 * Resolution is id-first because `categoryName` is a mutable display label — a host renaming a
 * tier must not re-price an in-flight checkout. The name path is kept for clients that predate
 * `ticketTierId` and is matched case/whitespace-insensitively.
 *
 * @returns {{tier: object|null, requested: boolean}} `requested` is true when the caller asked
 *   for a specific tier, which lets the caller distinguish "no selection" from "bad selection".
 */
const resolveEventTier = (event, { ticketTierId = null, ticketCategory = '' } = {}) => {
  const tiers = Array.isArray(event.ticketTiers) ? event.ticketTiers : [];
  const requested = Boolean(ticketTierId || String(ticketCategory || '').trim());

  if (tiers.length === 0) return { tier: null, requested };

  if (ticketTierId) {
    const byId = tiers.find((t) => String(t._id) === String(ticketTierId));
    if (byId) return { tier: byId, requested };
  }

  const wanted = normalizeCategoryName(ticketCategory);
  if (wanted) {
    const byName = tiers.find((t) => normalizeCategoryName(t.categoryName) === wanted);
    if (byName) return { tier: byName, requested };
  }

  // Nothing requested -> the first tier remains the default, as before.
  if (!requested) return { tier: tiers[0], requested };

  return { tier: null, requested };
};

const getGroupSeatPrice = (event, normalizedBookedSeats, tierSelection = {}) => {
  let baseSeatPrice = Number(event.price || 0);
  let offers = Array.isArray(event.groupingOffers) ? event.groupingOffers : [];

  const { tier } = resolveEventTier(event, tierSelection);
  if (tier) {
    baseSeatPrice = Number(tier.price || 0);
    offers = Array.isArray(tier.groupingOffers) ? tier.groupingOffers : [];
  }

  const identity = {
    ticketTierId: tier?._id ? String(tier._id) : null,
    ticketCategory: tier?.categoryName || '',
  };

  if (event.visibility === 'invite_only') {
    return { seatPrice: baseSeatPrice, groupOfferPeople: null, ...identity };
  }

  const applicableOffer = offers
    .filter((offer) => normalizedBookedSeats >= Number(offer.people || 0))
    .sort((a, b) => Number(b.people || 0) - Number(a.people || 0))[0];

  if (!applicableOffer) {
    return { seatPrice: baseSeatPrice, groupOfferPeople: null, ...identity };
  }

  return {
    seatPrice: Number(applicableOffer.price || 0),
    groupOfferPeople: Number(applicableOffer.people || 0),
    ...identity,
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

  const {
    couponCode = '',
    session = null,
    userId = null,
    ticketCategory = null,
    ticketTierId = null,
  } = options;

  if (pricingType !== 'Paid') {
    // Free events still resolve the tier so the registration records which category was chosen.
    const { tier } = resolveEventTier(event, { ticketTierId, ticketCategory });
    return {
      bookedSeats: normalizedBookedSeats,
      seatPrice: 0,
      subtotal: 0,
      couponCode: '',
      couponDiscount: 0,
      couponDetails: null,
      amount: 0,
      groupOfferPeople: null,
      ticketTierId: tier?._id ? String(tier._id) : null,
      ticketCategory: tier?.categoryName || '',
    };
  }

  const groupPricing = getGroupSeatPrice(event, normalizedBookedSeats, {
    ticketTierId,
    ticketCategory,
  });

  if (couponCode && groupPricing.groupOfferPeople !== null) {
    throw new Error('Promo codes cannot be combined with group discounts');
  }

  let subtotal = Math.max(0, groupPricing.seatPrice * normalizedBookedSeats);
  let vipDiscount = 0;

  // VIP Day Pass discount logic
  if (userId && event.source === 'admin') {
    try {
      const activeSub = await subscriptionService.getActiveSubscription(userId, 'User');
      if (activeSub && activeSub.plan && activeSub.plan.tier === 3 && activeSub.plan.period === 'day') {
        vipDiscount = Math.min(1000, subtotal);
        subtotal -= vipDiscount;
      }
    } catch (err) {
      console.error('Error fetching subscription for VIP event discount:', err);
    }
  }

  const coupon = await applyEventCoupon(event, subtotal, couponCode, { session, userId });
  const amount = Math.max(0, subtotal - coupon.couponDiscount);

  return {
    bookedSeats: normalizedBookedSeats,
    seatPrice: groupPricing.seatPrice,
    subtotal: subtotal + vipDiscount, // Original subtotal before VIP discount
    vipDiscount,
    couponCode: coupon.couponCode,
    couponDiscount: coupon.couponDiscount,
    couponDetails: coupon.couponDetails || null,
    amount,
    groupOfferPeople: groupPricing.groupOfferPeople,
    // The tier this price was actually derived from. Callers must persist THIS rather than the
    // requested value, so the stored category can never disagree with the amount charged.
    ticketTierId: groupPricing.ticketTierId,
    ticketCategory: groupPricing.ticketCategory,
  };
};

module.exports = {
  calculateEventPrice,
  normalizeBookedSeats,
  normalizeCategoryName,
  resolveEventTier,
};
