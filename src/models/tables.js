/**
 * @swagger
 * components:
 *   schemas:
 *     Table:
 *       type: object
 *       required:
 *         - table_no
 *         - occupancy
 *         - entity
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the table
 *           example: 60d0fe4f5311236168a109c0
 *         table_no:
 *           type: string
 *           description: The unique table number/identifier
 *           example: TBL001
 *         occupancy:
 *           type: number
 *           description: The maximum occupancy of the table
 *           example: 4
 *         isAvailable:
 *           type: boolean
 *           description: Indicates if the table is currently available
 *           example: true
 *         entity:
 *           type: string
 *           description: ID of the entity (restaurant) this table belongs to
 *           example: 60d0fe4f5311236168a109c1
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the table was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the table was last updated
 *           example: 2025-12-01T10:30:00.000Z
 */
const mongoose = require('mongoose');

const tableSchema = new mongoose.Schema(
  {
    table_no: {
      type: String,
      required: true,
      match: /^[a-zA-Z0-9]*$/,
    },
    occupancy: {
      type: Number,
      required: true,
    },
    isAvailable: {
      type: Boolean,
    },
    spaceType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MasterData',
      required: false,
    },
    entity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Entity',
      required: true,
    },
  },
  { timestamps: true },
);

// Compound index for efficient table lookups per entity
tableSchema.index({ entity: 1, isAvailable: 1 });

const Table = mongoose.model('Table', tableSchema);
module.exports = Table;
