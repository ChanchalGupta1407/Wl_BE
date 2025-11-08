/**
 * @swagger
 * components:
 *   schemas:
 *     KeyHighlight:
 *       type: object
 *       required:
 *         - name
 *         - icon
 *         - createdBy
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the key highlight
 *           example: 60d0fe4f5311236168a109c0
 *         name:
 *           type: string
 *           description: Name of the key highlight
 *           example: Free WiFi
 *         icon:
 *           type: string
 *           description: Icon associated with the highlight
 *           example: wifi-icon.png
 *         createdBy:
 *           type: string
 *           description: ID of the user who created this highlight
 *           example: 60d0fe4f5311236168a109c1
 *         entityId:
 *           type: string
 *           description: ID of the entity this highlight belongs to (if specific to an entity)
 *           example: 60d0fe4f5311236168a109c2
 *         referenceId:
 *           type: string
 *           description: ID of a master KeyHighlight if this is a custom highlight
 *           example: 60d0fe4f5311236168a109c3
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the key highlight was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the key highlight was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const KeyHighlightSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    icon: {
      type: String,
      required: true,
      trim: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      default: null,
    },

    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'KeyHighlight',
      default: null,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('KeyHighlight', KeyHighlightSchema);
