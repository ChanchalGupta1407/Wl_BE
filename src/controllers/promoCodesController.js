import PromoCode from '../models/promoCodes.js';

export const createPromoCode = async (req, res) => {
  try {
    const { entity_id, code, discount_value, max_uses, valid_until } = req.body;

    if (!entity_id || !code || !discount_value) {
      return res.status(400).json({
        success: false,
        message: 'Entity, code and discount value are required',
      });
    }

    const promo = await PromoCode.create({
      entity_id,
      code,
      discount_value,
      max_uses,
      valid_until,
    });

    res.status(201).json({ success: true, data: promo });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Promo code already exists for this entity',
      });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getPromoCodes = async (req, res) => {
  try {
    const { entity_id, is_active } = req.query;

    const filter = {};
    if (entity_id) filter.entity_id = entity_id;
    if (is_active !== undefined) filter.is_active = is_active === 'true';

    const promos = await PromoCode.find(filter)
      .sort({ createdAt: -1 });

    res.json({ success: true, data: promos });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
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
    const { code, discount_value, is_active } = req.body;

    // Validation
    if (!code || discount_value === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Promo code and discount value are required',
      });
    }

    const promo = await PromoCode.findById(id);

    if (!promo) {
      return res.status(404).json({
        success: false,
        message: 'Promo code not found',
      });
    }

    // Update only allowed fields
    promo.code = code.toUpperCase();
    promo.discount_value = Number(discount_value);
    promo.is_active = Boolean(is_active);

    await promo.save();

    res.json({
      success: true,
      message: 'Promo code updated successfully',
      data: promo,
    });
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


