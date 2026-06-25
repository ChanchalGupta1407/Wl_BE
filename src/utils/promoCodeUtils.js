const PromoCode = require('../models/promoCodes');
const { parseDateTimeIST } = require('./eventUtils');

/**
 * Synchronize incoming coupon payload with the PromoCode model
 */
const syncEventPromoCodes = async (eventId, couponsPayload) => {
  if (!Array.isArray(couponsPayload)) return;
  const existingPromos = await PromoCode.find({ event_id: eventId });
  const incomingCodes = couponsPayload.map(c => c?.code?.toUpperCase()).filter(Boolean);

  // Deactivate promos that were removed
  for (const p of existingPromos) {
    if (!incomingCodes.includes(p.code)) {
      p.is_active = false;
      await p.save();
    }
  }

  // Create or update promos
  for (const c of couponsPayload) {
    if (!c.code) continue;
    let promo = existingPromos.find(p => p.code === c.code.toUpperCase());
    if (!promo) {
      promo = new PromoCode({
        event_id: eventId,
        code: c.code.toUpperCase(),
        apply_to_events: true,
      });
    }
    promo.discount_type = c.discountType === 'Flat' ? 'fixed_amount' : 'percentage';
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
        one_time_per_user: Number(c.maxUsesPerUser) === 1
      };
    }
    
    await promo.save();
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

  const eventIds = eventList.map(e => e._id);
  const promos = await PromoCode.find({ event_id: { $in: eventIds }, is_active: true });

  const promosByEvent = promos.reduce((acc, promo) => {
    if (!options.includeHiddenCoupons && promo.is_hidden) return acc;
    const eid = promo.event_id.toString();
    if (!acc[eid]) acc[eid] = [];
    
    acc[eid].push({
      code: promo.code,
      discountType: promo.discount_type === 'fixed_amount' ? 'Flat' : 'Percentage',
      discountValue: promo.discount_value,
      maxTotalUses: promo.max_uses || null,
      maxUsesPerUser: promo.special_promo_config?.one_time_per_user ? 1 : null,
      expiryDate: promo.valid_until ? promo.valid_until.toISOString() : null,
      expiryTime: promo.valid_until ? promo.valid_until.toISOString().substring(11, 16) : null,
      isActive: promo.is_active,
      isHidden: promo.is_hidden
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
  syncEventPromoCodes,
  attachPromoCodesToEvents
};
