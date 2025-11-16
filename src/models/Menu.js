/**
 * @swagger
 * components:
 *   schemas:
 *     MenuItem:
 *       type: object
 *       required:
 *         - name
 *         - price
 *         - category
 *         - entity
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the menu item
 *           example: 60d0fe4f5311236168a109c0
 *         name:
 *           type: string
 *           description: Name of the menu item
 *           example: Margherita Pizza
 *         description:
 *           type: string
 *           description: Description of the menu item
 *           example: Classic pizza with tomato, mozzarella, and basil.
 *         price:
 *           type: number
 *           format: float
 *           description: Price of the menu item
 *           example: 12.99
 *         category:
 *           type: string
 *           enum: [Appetizer, Main Course, Dessert, Drink, Other]
 *           description: Category of the menu item
 *           example: Main Course
 *         image:
 *           type: string
 *           description: URL to the image of the menu item
 *           example: https://example.com/pizza.jpg
 *         entity:
 *           type: string
 *           description: ID of the entity (restaurant/venue) this menu item belongs to
 *           example: 60d0fe4f5311236168a109c1
 *         isAvailable:
 *           type: boolean
 *           description: Indicates if the menu item is currently available
 *           example: true
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the menu item was created
 *           example: 2025-12-01T10:00:00.000Z
 */
const mongoose = require('mongoose');

const menuSchema = new mongoose.Schema({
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
  },
  category: {
    type: String,
    required: true,
    enum: ['Appetizer', 'Main Course', 'Dessert', 'Drink', 'Other'], // Example categories
  },
  image: {
    type: String, // URL to the image
  },
  entity: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Entity',
    required: true,
  },
  isAvailable: {
    type: Boolean,
    default: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Menu', menuSchema);
