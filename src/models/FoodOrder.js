const mongoose = require('mongoose');

const foodOrderItemSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Menu',
      required: true,
    },
    // Snapshots at order time (in case menu changes later)
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    customizations: [
      {
        groupName: String,
        selected: [
          {
            label: String,
            extraPrice: { type: Number, default: 0 },
          },
        ],
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);

const foodOrderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      unique: true,
      required: true,
    },

    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    entity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },

    // Required link to a confirmed booking
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },

    // Scheduling: for future bookings, when the food should be ready
    scheduledFor: { type: Date, default: null },
    isScheduled: { type: Boolean, default: false },

    items: {
      type: [foodOrderItemSchema],
      required: true,
      validate: {
        validator: (v) => v.length > 0,
        message: 'Order must contain at least one item.',
      },
    },

    // Pricing
    totalAmount: { type: Number, required: true, min: 0 },
    creditsUsed: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    finalAmount: { type: Number, required: true, min: 0 },

    // Order lifecycle
    status: {
      type: String,
      enum: ['PLACED', 'CONFIRMED', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED', 'REJECTED'],
      default: 'PLACED',
    },

    // Payment
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'PAID', 'REFUNDED'],
      default: 'PENDING',
    },
    paymentMethod: {
      type: String,
      enum: ['razorpay', 'wallet', 'credits', 'partial', 'complementary'],
    },
    paymentId: { type: String },

    // Order type
    orderType: {
      type: String,
      enum: ['dine-in', 'takeaway'],
      default: 'dine-in',
    },

    specialInstructions: { type: String, trim: true, maxlength: 500 },

    // Timing
    estimatedReadyTime: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    cancellationReason: { type: String, trim: true },

    // Refund tracking
    refundAmount: { type: Number, default: 0 },
    refundStatus: {
      type: String,
      enum: ['none', 'pending', 'processed', 'failed', 'pending_user_choice'],
      default: 'none',
    },
    refundMode: {
      type: String,
      enum: ['original', 'credits', null],
      default: null,
    },
    // Razorpay refund id — without this a gateway refund cannot be reconciled from the DB.
    refundId: { type: String, default: null },
    refundInitiatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Indexes
foodOrderSchema.index({ customer: 1, createdAt: -1 });
foodOrderSchema.index({ entity: 1, status: 1, createdAt: -1 });
foodOrderSchema.index({ booking: 1 });

// Auto-generate order number before validation
foodOrderSchema.pre('validate', async function (next) {
  if (!this.orderNumber) {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.orderNumber = `WL-FO-${timestamp}-${random}`;
  }
  next();
});

// Status transition validation
foodOrderSchema.pre('save', function (next) {
  if (this.isModified('status') && !this.isNew) {
    // PREPARING -> CANCELLED is permitted because cancelOrder allows rejecting an order
    // that is already being prepared. When the two disagreed, the refund fired and the
    // subsequent save() threw, leaving the money refunded at the gateway and unrecorded here.
    const validTransitions = {
      PLACED: ['CONFIRMED', 'CANCELLED', 'REJECTED'],
      CONFIRMED: ['PREPARING', 'CANCELLED', 'REJECTED'],
      PREPARING: ['READY', 'CANCELLED', 'REJECTED'],
      READY: ['DELIVERED'],
      DELIVERED: [],
      CANCELLED: [],
      REJECTED: [],
    };

    const previousStatus = this._previousStatus;
    if (previousStatus && !validTransitions[previousStatus]?.includes(this.status)) {
      return next(new Error(`Invalid status transition from ${previousStatus} to ${this.status}`));
    }
  }
  next();
});

const FoodOrder = mongoose.model('FoodOrder', foodOrderSchema);
module.exports = FoodOrder;
