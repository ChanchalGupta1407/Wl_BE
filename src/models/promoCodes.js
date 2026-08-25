const mongoose = require('mongoose');

const promoCodeSchema = new mongoose.Schema(
  {
    // For global promos (like ISTART), entity_id can be null
    entity_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: false,
      default: null,
    },

    event_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: false,
      default: null,
    },

    // Global promo flag (for platform-wide promos like ISTART)
    is_global: {
      type: Boolean,
      default: false,
      index: true,
    },

    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },

    discount_type: {
      type: String,
      enum: ['percentage', 'fixed_amount', 'free_hours'],
      default: 'percentage',
    },

    discount_value: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: function (v) {
          // Percentage discounts must be between 1 and 100
          // fixed_amount (Flat) and free_hours are in rupees — only min applies
          if (this.discount_type === 'percentage') {
            return v >= 1 && v <= 100;
          }
          return v >= 1;
        },
        // Mongoose does not pass the document to this callback, so branch on the value: the
        // validator above only rejects values above 100 for percentages, and anything below 1.
        message: function (props) {
          if (props.value > 100) {
            return `Percentage discount must be between 1 and 100, got ${props.value}`;
          }
          return `Discount value must be at least 1, got ${props.value}`;
        },
      },
    },

    max_uses: {
      type: Number,
      default: 0, // 0 = unlimited
    },

    current_uses: {
      type: Number,
      default: 0,
    },

    // For free_hours promo type (like ISTART)
    free_hours_value: {
      type: Number,
      default: 0,
    },

    // Special promo configuration (for ISTART)
    special_promo_config: {
      is_special: { type: Boolean, default: false },
      one_time_per_user: { type: Boolean, default: false },
      /** When true, only users with no prior CONFIRMED/ACTIVE/COMPLETED booking may apply this promo. */
      first_booking_only: { type: Boolean, default: false },
      max_booking_hours: { type: Number, default: null },
      max_guests: { type: Number, default: null },
    },

    // Track which users have used this promo (for one_time_per_user enforcement)
    used_by_users: [
      {
        user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        used_at: { type: Date, default: Date.now },
        booking_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
      },
    ],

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
    apply_to_events: {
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

    is_hidden: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

// Prevent duplicate promo code per owner. `event_id` is part of the key because event coupons are
// created with `entity_id: null` — without it every event promo would collide with every other
// event promo (and with any global promo) that happens to share a code.
// Global promos stay unique as (code, null, null); entity promos as (code, entityId, null).
// NOTE: the old `code_1_entity_id_1` index must be dropped manually per environment — mongoose
// only creates indexes, it never removes superseded ones.
promoCodeSchema.index({ code: 1, entity_id: 1, event_id: 1 }, { unique: true });

module.exports = mongoose.model('PromoCode', promoCodeSchema);
