import PromoCode from '../models/promoCodes.js';

export const createPromoCode = async (req, res) => {
  try {
    const {
      entity_id,
      code,
      discount_value,
      max_uses,
      valid_until,
      apply_to_bookings,
      apply_to_fnb_orders,
      voucher_image_url, 
    } = req.body;

    if (!entity_id || !code || !discount_value) {
      return res.status(400).json({
        success: false,
        message: 'Entity, code and discount value are required',
      });
    }

    let voucherImageUrl = null;
    if (voucher_image_url) {
      voucherImageUrl = voucher_image_url;
    }

    const promo = await PromoCode.create({
      entity_id,
      code,
      discount_value,
      max_uses,
      valid_until,
      apply_to_bookings,
      apply_to_fnb_orders,
      voucher_image: voucherImageUrl,
    });

    res.status(201).json({
      success: true,
      message: 'Promo code created successfully',
      data: promo,
    });

  } catch (error) {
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

export const getPromoCodes = async (req, res) => {
  try {
    const { entity_id, is_active } = req.query;

    const filter = {};
    if (entity_id) filter.entity_id = entity_id;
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

export const validatePromoCode = async (req, res) => {
  try {
    const { entity_id, code } = req.body;

    if (!entity_id || !code) {
      return res
        .status(400)
        .json({ success: false, message: 'entity_id and code are required' });
    }

    const promo = await PromoCode.findOne({
      code,
      entity_id,
      is_active: true,
    });

    if (!promo) {
      return res
        .status(404)
        .json({ success: false, message: 'Promo code not found' });
    }

    // Check expiry
    if (promo.valid_until && promo.valid_until < new Date()) {
      return res
        .status(400)
        .json({ success: false, message: 'Promo code has expired' });
    }

    // Check usage limit
    if (promo.max_uses > 0 && promo.current_uses >= promo.max_uses) {
      return res
        .status(400)
        .json({ success: false, message: 'Promo code has reached its limit' });
    }

    res.json({ success: true, data: promo });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deletePromoCode = async (req, res) => {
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
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export const updatePromoCode = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      entity_id,
      code,
      discount_type,
      discount_value,
      max_uses,
      voucher_image_url,
      apply_to_bookings,
      apply_to_fnb_orders,
      valid_until,
      is_active,
    } = req.body;
  


    const promo = await PromoCode.findById(id);

    if (!promo) {
      return res.status(404).json({ success: false, message: 'Promo code not found' });
    }

    // Update fields if provided (keep existing values otherwise)
    if (entity_id !== undefined) promo.entity_id = entity_id;
    if (code !== undefined) promo.code = String(code).toUpperCase().trim();
    if (discount_type !== undefined) promo.discount_type = discount_type;
    if (discount_value !== undefined) promo.discount_value = Number(discount_value);
    if (max_uses !== undefined) promo.max_uses = Number(max_uses);
    if (voucher_image_url !== undefined) promo.voucher_image = voucher_image_url || null;
    if (apply_to_bookings !== undefined) promo.apply_to_bookings = Boolean(apply_to_bookings);
    if (apply_to_fnb_orders !== undefined) promo.apply_to_fnb_orders = Boolean(apply_to_fnb_orders);
    if (valid_until !== undefined) promo.valid_until = valid_until ? new Date(valid_until) : null;
    if (is_active !== undefined) promo.is_active = Boolean(is_active);

    await promo.save();

    res.json({ success: true, message: 'Promo code updated successfully', data: promo });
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

export const getPromoCodesByEntity = async (req, res) => {
  try {
    const { entityId } = req.params;
    const { is_active } = req.query;

    if (!entityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity ID is required',
      });
    }

    const filter = { entity_id: entityId };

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


