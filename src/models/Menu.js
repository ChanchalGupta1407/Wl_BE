const mongoose = require('mongoose');

const BUYING_CATEGORIES = [
  'Complementary Meals',
  'Workleisure Combo Meals',
  'Breakfast Meals',
  'Gym Freaks Meals',
  'Foody Meals',
  'Healthy Meals',
  'Fresh Meals',
  'Jain Meals',
  'Chai Sutta',
  'Beer with Chakna',
  'Friends Drinks',
  'Party Drinks',
  'Other',
];

const menuSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },

    // Entity's own categorization (e.g., "Starters", "Main Course", "Beverages")
    category: {
      type: String,
      required: true,
      trim: true,
    },

    // Workleisure's fixed 12+1 buying categories
    buyingCategory: {
      type: String,
      enum: BUYING_CATEGORIES,
      default: 'Other',
    },

    // Dietary classification
    foodType: {
      type: String,
      enum: ['veg', 'non-veg', 'egg', 'vegan'],
      default: 'veg',
    },

    // Searchable tags (e.g., ["spicy", "gluten-free", "bestseller"])
    tags: [{ type: String, trim: true }],

    // Estimated preparation time in minutes
    preparationTime: {
      type: Number,
      default: 15,
      min: 0,
    },

    // Serving info (e.g., "Serves 1", "500ml", "2 pieces")
    servingSize: {
      type: String,
      trim: true,
    },

    // Customization groups
    customizations: [
      {
        name: { type: String, required: true },
        isRequired: { type: Boolean, default: false },
        minSelections: { type: Number, default: 0 },
        maxSelections: { type: Number, default: 1 },
        options: [
          {
            label: { type: String, required: true },
            extraPrice: { type: Number, default: 0, min: 0 },
          },
        ],
      },
    ],

    // Menu scheduling
    availableFromTime: { type: String }, // e.g. "08:00"
    availableToTime: { type: String }, // e.g. "23:00"

    // Flags
    isRecommended: { type: Boolean, default: false },
    isAvailable: { type: Boolean, default: true },

    // Display ordering within category
    sortOrder: { type: Number, default: 0 },

    // Image URL
    image: { type: String },

    // Entity reference
    entity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },
  },
  { timestamps: true },
);

// Compound indexes for efficient queries
menuSchema.index({ entity: 1, buyingCategory: 1 });
menuSchema.index({ entity: 1, isAvailable: 1 });
menuSchema.index({ entity: 1, category: 1 });
menuSchema.index({ entity: 1, foodType: 1 });

module.exports = mongoose.model('Menu', menuSchema);
module.exports.BUYING_CATEGORIES = BUYING_CATEGORIES;
