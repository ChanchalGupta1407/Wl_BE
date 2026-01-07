import mongoose from 'mongoose';

const promoCodeSchema = new mongoose.Schema(
  {
    entity_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },

    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },

    discount_type: {
      type: String,
      enum: ['percentage'],
      default: 'percentage',
    },

    discount_value: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
    },

    max_uses: {
      type: Number,
      default: 0, // 0 = unlimited
    },

    current_uses: {
      type: Number,
      default: 0,
    },
    voucher_image: {
      type: String,
      default: null,
    },

    apply_to_bookings: {
      type: Boolean,
      default: false,
    },

    apply_to_fnb_orders: {
      type: Boolean,
      default: false,
    },
    valid_until: {
      type: Date,
      default: null,
    },

    is_active: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Prevent duplicate promo code per entity
promoCodeSchema.index({ code: 1, entity_id: 1 }, { unique: true });

export default mongoose.model('PromoCode', promoCodeSchema);
