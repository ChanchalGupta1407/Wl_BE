/**
 * @swagger
 * components:
 *   schemas:
 *     Invitation:
 *       type: object
 *       required:
 *         - organisation
 *         - email
 *         - role
 *         - token
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the invitation
 *           example: 60d0fe4f5311236168a109c0
 *         organisation:
 *           type: string
 *           description: ID of the organisation sending the invitation
 *           example: 60d0fe4f5311236168a109c1
 *         email:
 *           type: string
 *           format: email
 *           description: Email address of the invited user
 *           example: invited.user@example.com
 *         role:
 *           type: string
 *           description: Role assigned to the invited user
 *           example: employee
 *         status:
 *           type: string
 *           enum: [pending, accepted, rejected]
 *           description: Status of the invitation
 *           example: pending
 *         token:
 *           type: string
 *           description: Unique token for the invitation
 *           example: some_unique_invitation_token
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the invitation was created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the invitation was last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const invitationSchema = new mongoose.Schema(
  {
    organisation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organisation',
      required: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    role: {
      type: String,
      required: true,
      default: 'employee',
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending',
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Invitation', invitationSchema);
