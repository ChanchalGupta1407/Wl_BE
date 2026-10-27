const PromoCode = require('../models/promoCodes');
const { parseDateTimeIST } = require('./eventUtils');

const EVENT_TIME_ZONE = 'Asia/Kolkata';
const FLAT_DISCOUNT_TYPES = new Set(['Value', 'Flat']);
const VALID_DISCOUNT_TYPES = new Set(['Percentage', 'Value', 'Flat']);

const normalizeCode = (code) =>
  String(code || '')
    .trim()
    .toUpperCase();

/** `HH:MM` of a Date as seen in IST — `valid_until` is stored in UTC but authored in IST. */
const getISTTime = (date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: EVENT_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

/**
 * Validates an incoming event coupon payload *before* the event is persisted.
 *
 * `syncEventPromoCodes` writes to a second collection with its own constraints (`discount_value`
 * min 1, percentages capped at 100). It runs after the event has been saved, so an invalid coupon
 * used to surface as a 500 with the event already written and the coupon missing from every
 * subsequent GET. Validating up front turns those into a clean 400.
 *
 * Codes are only checked for uniqueness *within this event* — promo codes are looked up per event
 * (see `applyEventCoupon`), so two events sharing a code is legitimate.
 *
 * @returns {string|null} an error message, or null when the payload is acceptable
 */
const validateEventCouponsPayload = (couponsPayload) => {
  if (!Array.isArray(couponsPayload) || couponsPayload.length === 0) return null;

  const seenCodes = new Set();

  for (const [index, coupon] of couponsPayload.entries()) {
    const label = `Coupon ${index + 1}`;
    const code = normalizeCode(coupon?.code);

    if (!code) {
      return `${label}: coupon code is required`;
    }

    if (seenCodes.has(code)) {
      return `${label}: the code ${code} is used more than once — each coupon needs its own code`;
    }
    seenCodes.add(code);

    const discountType = coupon?.discountType || 'Percentage';
    if (!VALID_DISCOUNT_TYPES.has(discountType)) {
      return `${label} (${code}): discount type must be Percentage or Value`;
    }

    const discountValue = Number(coupon?.discountValue);
    if (!Number.isFinite(discountValue) || !Number.isInteger(discountValue) || discountValue < 1) {
      return `${label} (${code}): discount value must be a whole number of at least 1`;
    }

    if (!FLAT_DISCOUNT_TYPES.has(discountType) && discountValue > 100) {
      return `${label} (${code}): a percentage discount cannot exceed 100`;
    }
  }

  return null;
};

/**
 * Synchronize incoming coupon payload with the PromoCode model
 */
const syncEventPromoCodes = async (eventId, couponsPayload) => {
  if (!Array.isArray(couponsPayload)) return;
  const existingPromos = await PromoCode.find({ event_id: eventId });
  const promosByCode = new Map(existingPromos.map((p) => [p.code, p]));

  // Keep the last entry per code so a payload that repeats a code cannot create two promo docs.
  const couponsByCode = new Map();
  for (const coupon of couponsPayload) {
    const code = normalizeCode(coupon?.code);
    if (code) couponsByCode.set(code, coupon);
  }

  // Deactivate promos that were removed
  for (const p of existingPromos) {
    if (!couponsByCode.has(p.code)) {
      p.is_active = false;
      await p.save();
    }
  }

  // Create or update promos
  for (const [code, c] of couponsByCode) {
    let promo = promosByCode.get(code);
    if (!promo) {
      promo = new PromoCode({
        event_id: eventId,
        code,
        apply_to_events: true,
      });
    }
    promo.discount_type = FLAT_DISCOUNT_TYPES.has(c.discountType) ? 'fixed_amount' : 'percentage';
    promo.discount_value = Number(c.discountValue) || 0;
    promo.max_uses = Number(c.maxTotalUses) || 0;
    promo.is_hidden = Boolean(c.isHidden);
    promo.is_active = c.isActive !== false;

    const expiryStr = c.expiryDateTime || c.expiryDate;
    if (expiryStr) {
      promo.valid_until = parseDateTimeIST(expiryStr);
    } else {
      promo.valid_until = null;
    }

    // We map maxUsesPerUser to special_promo_config.one_time_per_user (assuming 1 is standard limit)
    if (c.maxUsesPerUser) {
      promo.special_promo_config = {
        ...promo.special_promo_config,
        one_time_per_user: Number(c.maxUsesPerUser) === 1,
      };
    }

    try {
      await promo.save();
    } catch (err) {
      if (err?.code === 11000) {
        // If legacy code_1_entity_id_1 index is still active, auto-drop it and retry save
        try {
          const promoCollection = PromoCode.collection;
          const indexes = await promoCollection.indexes();
          if (indexes.some((idx) => idx.name === 'code_1_entity_id_1')) {
            await promoCollection.dropIndex('code_1_entity_id_1');
            await promo.save();
            continue;
          }
        } catch (dropErr) {
          // If drop/retry fails, continue to clean error handling
        }

        throw new Error(
          `Coupon code "${code}" is already used for this event. Each coupon for this event must have a distinct code.`,
        );
      }
      throw err;
    }
  }
};

/**
 * Attaches PromoCodes to event objects for client consumption
 */
const attachPromoCodesToEvents = async (events, options = {}) => {
  if (!events) return events;
  const isArray = Array.isArray(events);
  const eventList = isArray ? events : [events];
  if (eventList.length === 0) return events;

  const eventIds = eventList.map((e) => e._id);
  const promos = await PromoCode.find({ event_id: { $in: eventIds }, is_active: true });

  const promosByEvent = promos.reduce((acc, promo) => {
    if (!options.includeHiddenCoupons && promo.is_hidden) return acc;
    const eid = promo.event_id.toString();
    if (!acc[eid]) acc[eid] = [];

    acc[eid].push({
      code: promo.code,
      discountType: promo.discount_type === 'fixed_amount' ? 'Value' : 'Percentage',
      discountValue: promo.discount_value,
      maxTotalUses: promo.max_uses || null,
      maxUsesPerUser: promo.special_promo_config?.one_time_per_user ? 1 : null,
      expiryDate: promo.valid_until ? promo.valid_until.toISOString() : null,
      // IST, not UTC: coupon expiry is authored in IST, so a 23:59 cut-off must read back as 23:59.
      expiryTime: promo.valid_until ? getISTTime(promo.valid_until) : null,
      isActive: promo.is_active,
      isHidden: promo.is_hidden,
    });
    return acc;
  }, {});

  const attachToEvent = (eventDoc) => {
    const isDoc = typeof eventDoc.toObject === 'function';
    const obj = isDoc ? eventDoc.toObject({ virtuals: true }) : { ...eventDoc };
    obj.coupons = promosByEvent[obj._id.toString()] || [];
    return obj;
  };

  return isArray ? eventList.map(attachToEvent) : attachToEvent(events);
};

module.exports = {
  validateEventCouponsPayload,
  syncEventPromoCodes,
  attachPromoCodesToEvents,
};
