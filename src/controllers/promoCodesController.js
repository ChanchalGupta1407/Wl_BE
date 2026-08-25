const PromoCode = require('../models/promoCodes');
const User = require('../models/user');
const ActiveSubscription = require('../models/activeSubscription');
const { promoCache, getOrSetCache, invalidatePromoCache } = require('../utils/cache');
const logger = require('../utils/logger');
const { parseEndOfDayIST } = require('../utils/eventUtils');
const { isEligibleForFirstBookingFree } = require('../services/firstBookingService');

exports.createPromoCode = async (req, res) => {
  try {
    const {
      entity_id,
      event_id,
      code,
      discount_type,
      discount_value,
      free_hours_value,
      max_uses,
      valid_until,
      apply_to_bookings,
      apply_to_fnb_orders,
      apply_to_events,
      voucher_image_url,
      is_global,
      special_promo_config,
      is_active,
    } = req.body;

    // For global promos, entity_id is not required
    if (!is_global && !entity_id) {
      return res.status(400).json({
        success: false,
        message: 'Entity is required for non-global promo codes',
      });
    }

    if (!code) {
      return res.status(400).json({
        success: false,
        message: 'Promo code is required',
      });
    }

    let voucherImageUrl = voucher_image_url || null;

    const promo = await PromoCode.create({
      entity_id: is_global ? null : entity_id,
      event_id: event_id || null,
      is_global: !!is_global,
      code: code.toUpperCase(),
      discount_type: discount_type || 'percentage',
      discount_value: discount_value || 100,
      free_hours_value: free_hours_value || 0,
      max_uses: max_uses || 0,
      valid_until: parseEndOfDayIST(valid_until),
      apply_to_bookings: !!apply_to_bookings,
      apply_to_fnb_orders: !!apply_to_fnb_orders,
      apply_to_events: !!apply_to_events,
      voucher_image: voucherImageUrl,
      special_promo_config: special_promo_config || null,
      is_active: is_active !== undefined ? Boolean(is_active) : true,
    });

    res.status(201).json({
      success: true,
      message: 'Promo code created successfully',
      data: promo,
    });

    invalidatePromoCache(code, is_global ? null : entity_id);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Promo code already exists',
      });
    }

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

exports.getPromoCodes = async (req, res) => {
  try {
    const { entity_id, is_active } = req.query;

    const filter = {};

    // When filtering by entity, also include global promos (matches getPromoCodesByEntity behaviour)
    if (entity_id) {
      filter.$or = [{ entity_id }, { is_global: true }];
    }

    if (is_active !== undefined) filter.is_active = is_active === 'true';

    const promos = await PromoCode.find(filter)
      .populate({
        path: 'entity_id',
        select: 'name',
      })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: promos,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


exports.validatePromoCode = async (req, res) => {
  try {
    const { entity_id, code } = req.body;

    if (!entity_id || !code) {
      return res.status(400).json({ success: false, message: 'entity_id and code are required' });
    }

    const upperCode = String(code).toUpperCase().trim();
    const cacheKey = entity_id ? `promo_entity_${entity_id}_${upperCode}` : `promo_global_${upperCode}`;

    const promo = await getOrSetCache(promoCache, cacheKey, 3600, async () => {
      const query = { code: upperCode, is_active: true };

      let foundPromo = await PromoCode.findOne({ ...query, is_global: true }).lean();
      if (!foundPromo) {
        foundPromo = await PromoCode.findOne({ ...query, entity_id, is_global: { $ne: true } }).lean();
      }
      if (!foundPromo) throw new Error('Promo code not found');
      return foundPromo;
    }).catch((err) => {
      if (err.message === 'Promo code not found') return null;
      throw err;
    });

    if (!promo) {
      return res.status(404).json({ success: false, message: 'Promo code not found' });
    }

    // Check expiry
    if (promo.valid_until && promo.valid_until < new Date()) {
      return res.status(400).json({ success: false, message: 'Promo code has expired' });
    }

    // Check usage limit
    if (promo.max_uses > 0 && promo.current_uses >= promo.max_uses) {
      return res.status(400).json({ success: false, message: 'Promo code has reached its limit' });
    }

    res.json({ success: true, data: promo });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.deletePromoCode = async (req, res) => {
  try {
    const { id } = req.params;
    const promo = await PromoCode.findByIdAndDelete(id);

    if (!promo) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found',
      });
    }

    res.json({
      success: true,
      message: 'Promo code deleted successfully',
      data: promo,
    });

    invalidatePromoCache(promo.code, promo.entity_id);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

exports.updatePromoCode = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      entity_id,
      event_id,
      code,
      discount_type,
      discount_value,
      max_uses,
      voucher_image_url,
      apply_to_bookings,
      apply_to_fnb_orders,
      apply_to_events,
      valid_until,
      is_active,
      is_global,
      free_hours_value,
      special_promo_config,
    } = req.body;

    const promo = await PromoCode.findById(id);

    if (!promo) {
      return res.status(404).json({ success: false, message: 'Promo code not found' });
    }

    // Update fields if provided (keep existing values otherwise)
    if (is_global !== undefined) {
      promo.is_global = Boolean(is_global);
      if (promo.is_global) promo.entity_id = null;
    }
    if (entity_id !== undefined && !promo.is_global) promo.entity_id = entity_id;
    if (event_id !== undefined) promo.event_id = event_id || null;
    if (code !== undefined) promo.code = String(code).toUpperCase().trim();
    if (discount_type !== undefined) promo.discount_type = discount_type;
    if (discount_value !== undefined) promo.discount_value = Number(discount_value);
    if (free_hours_value !== undefined) promo.free_hours_value = Number(free_hours_value);
    if (special_promo_config !== undefined) promo.special_promo_config = special_promo_config;
    if (max_uses !== undefined) promo.max_uses = Number(max_uses);
    if (voucher_image_url !== undefined) promo.voucher_image = voucher_image_url || null;
    if (apply_to_bookings !== undefined) promo.apply_to_bookings = Boolean(apply_to_bookings);
    if (apply_to_fnb_orders !== undefined) promo.apply_to_fnb_orders = Boolean(apply_to_fnb_orders);
    if (apply_to_events !== undefined) promo.apply_to_events = Boolean(apply_to_events);
    if (valid_until !== undefined) promo.valid_until = parseEndOfDayIST(valid_until);
    if (is_active !== undefined) promo.is_active = Boolean(is_active);

    await promo.save();

    res.json({ success: true, message: 'Promo code updated successfully', data: promo });

    invalidatePromoCache(promo.code, promo.entity_id);
  } catch (error) {
    // Duplicate promo code protection
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Promo code already exists for this entity',
      });
    }

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

exports.getPromoCodesByEntity = async (req, res) => {
  try {
    const { entityId } = req.params;
    const { is_active } = req.query;

    if (!entityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity ID is required',
      });
    }

    const filter = {
      $or: [{ entity_id: entityId }, { is_global: true }],
    };

    if (is_active !== undefined) {
      filter.is_active = is_active === 'true';
    }

    const promos = await PromoCode.find(filter).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: promos,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// New endpoint for booking-specific promo code validation
exports.validatePromoCodeForBooking = async (req, res) => {
  try {
    const { code, entity_id, user_id, duration_hours, no_of_guests } = req.body;

    if (!code || !user_id) {
      return res.status(400).json({
        success: false,
        message: 'Code and user_id are required',
      });
    }

    // Find promo code (either global or entity-specific)
    const upperCode = String(code).toUpperCase().trim();
    const cacheKey = entity_id ? `promo_entity_${entity_id}_${upperCode}` : `promo_global_${upperCode}`;

    const promo = await getOrSetCache(promoCache, cacheKey, 3600, async () => {
      const query = {
        code: upperCode,
        is_active: true,
      };

      // Check for global promo first, then entity-specific
      let foundPromo = await PromoCode.findOne({ ...query, is_global: true }).lean();

      if (!foundPromo && entity_id) {
        foundPromo = await PromoCode.findOne({ ...query, entity_id, is_global: { $ne: true } }).lean();
      }

      if (!foundPromo) throw new Error('Promo code not found');
      return foundPromo;
    }).catch((err) => {
      if (err.message === 'Promo code not found') return null;
      throw err;
    });

    if (!promo) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found or not valid for this entity',
      });
    }

    // Check if promo applies to bookings
    if (!promo.apply_to_bookings) {
      return res.status(400).json({
        success: false,
        message: 'This promo code is not applicable to bookings',
      });
    }

    // Check expiry
    if (promo.valid_until && promo.valid_until < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'Promo code has expired',
      });
    }

    // Check global usage limit
    if (promo.max_uses > 0 && promo.current_uses >= promo.max_uses) {
      return res.status(400).json({
        success: false,
        message: 'Promo code has reached its usage limit',
      });
    }

    // For special promos (like ISTART), check user role and subscription
    if (promo.special_promo_config?.is_special) {
      // Check user role - ISTART is for professional users only
      const user = await User.findById(user_id);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found',
        });
      }

      if (user.role !== 'professional') {
        return res.status(403).json({
          success: false,
          message: 'This promo code is only available for professional users',
        });
      }

      // Check if user has active subscription - no stacking allowed
      const activeSubscription = await ActiveSubscription.findOne({
        subscriber: user_id,
        subscriberType: 'User',
        status: 'active',
        endDate: { $gt: new Date() },
      });

      if (activeSubscription) {
        return res.status(400).json({
          success: false,
          message: 'This promo code cannot be used with an active subscription',
        });
      }
    }
    // First-booking-only — validated on backend
    if (promo.special_promo_config?.first_booking_only) {
      const eligible = await isEligibleForFirstBookingFree(user_id);
      if (!eligible) {
        return res.status(400).json({
          success: false,
          message: 'This offer is only valid for your first booking',
        });
      }
    }

    // Check one-time-per-user restriction
    if (promo.special_promo_config?.one_time_per_user) {
      const hasUsed = promo.used_by_users?.some(
        (usage) => usage.user_id.toString() === user_id.toString(),
      );

      if (hasUsed) {
        return res.status(400).json({
          success: false,
          message: 'You have already used this promo code',
        });
      }
    }

    // Validate booking-specific constraints
    if (promo.special_promo_config?.max_booking_hours && duration_hours) {
      if (duration_hours > promo.special_promo_config.max_booking_hours) {
        return res.status(400).json({
          success: false,
          message: `This promo code is only valid for bookings up to ${promo.special_promo_config.max_booking_hours} hours`,
        });
      }
    }

    if (promo.special_promo_config?.max_guests && no_of_guests) {
      if (no_of_guests > promo.special_promo_config.max_guests) {
        return res.status(400).json({
          success: false,
          message: `This promo code is only valid for up to ${promo.special_promo_config.max_guests} guests`,
        });
      }
    }

    // Calculate discount based on promo type
    let discountInfo = {
      promo_type: promo.discount_type,
      promo_id: promo._id,
      promo_code: promo.code,
    };

    if (promo.discount_type === 'percentage') {
      discountInfo.discount_percentage = promo.discount_value;
    } else if (promo.discount_type === 'fixed_amount') {
      discountInfo.discount_amount = promo.discount_value;
    } else if (promo.discount_type === 'free_hours') {
      discountInfo.free_hours = promo.free_hours_value;
      discountInfo.is_free_booking = true;
    }

    res.json({
      success: true,
      data: promo,
      discountInfo,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.applyPromoCodeToBooking = async (req, res) => {
  try {
    const { promo_code_id, user_id, booking_id } = req.body;

    if (!promo_code_id || !user_id) {
      return res.status(400).json({
        success: false,
        message: 'promo_code_id and user_id are required',
      });
    }

    const initialPromo = await PromoCode.findById(promo_code_id);
    if (!initialPromo) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found',
      });
    }

    // Setup update payload
    let updatePayload = { $inc: { current_uses: 1 } };
    if (initialPromo.special_promo_config?.one_time_per_user) {
      updatePayload.$push = {
        used_by_users: {
          user_id,
          used_at: new Date(),
          booking_id,
        },
      };
    }

    // Build query with concurrency check
    const query = { _id: promo_code_id };
    if (initialPromo.max_uses > 0) {
      query.current_uses = { $lt: initialPromo.max_uses };
    }

    const promo = await PromoCode.findOneAndUpdate(query, updatePayload, { new: true });

    if (!promo) {
      return res.status(400).json({
        success: false,
        message:
          initialPromo.max_uses > 0 && initialPromo.current_uses >= initialPromo.max_uses
            ? 'Promo code has reached its usage limit'
            : 'Failed to apply promo code',
      });
    }

    res.json({
      success: true,
      message: 'Promo code applied successfully',
      data: promo,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Clone an existing promo code with a new code name, resetting usage
exports.clonePromoCode = async (req, res) => {
  try {
    const { id } = req.params;
    const { new_code } = req.body;

    if (!new_code) {
      return res.status(400).json({ success: false, message: 'new_code is required' });
    }

    const source = await PromoCode.findById(id).lean();
    if (!source) {
      return res.status(404).json({ success: false, message: 'Promo code not found' });
    }

    const { _id, createdAt, updatedAt, current_uses, used_by_users, ...rest } = source;

    const cloned = await PromoCode.create({
      ...rest,
      code: String(new_code).toUpperCase().trim(),
      current_uses: 0,
      used_by_users: [],
      is_active: true,
    });

    invalidatePromoCache(cloned.code, cloned.entity_id);

    res.status(201).json({
      success: true,
      message: 'Promo code cloned successfully',
      data: cloned,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'A promo code with that name already exists' });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

