/**
 * @swagger
 * components:
 *   schemas:
 *     BankDetails:
 *       type: object
 *       required:
 *         - userId
 *         - accountNumber
 *         - accountHolderName
 *         - ifscCode
 *         - bankName
 *       properties:
 *         _id:
 *           type: string
 *           description: The auto-generated ID of the bank details entry
 *           example: 60d0fe4f5311236168a109c0
 *         userId:
 *           type: string
 *           description: ID of the user these bank details belong to
 *           example: 60d0fe4f5311236168a109c1
 *         accountNumber:
 *           type: string
 *           description: Bank account number
 *           example: "1234567890123456"
 *         accountHolderName:
 *           type: string
 *           description: Name of the account holder
 *           example: "John Doe"
 *         ifscCode:
 *           type: string
 *           description: IFSC Code of the bank
 *           example: "HDFC0000001"
 *         bankName:
 *           type: string
 *           description: Name of the bank
 *           example: "HDFC Bank"
 *         branchName:
 *           type: string
 *           description: Name of the bank branch
 *           example: "Main Branch"
 *         isDefault:
 *           type: boolean
 *           description: Indicates if this is the default bank account for the user
 *           example: true
 *         isVerified:
 *           type: boolean
 *           description: Indicates if the bank details have been verified
 *           example: false
 *         isDeleted:
 *           type: boolean
 *           description: Flag for soft deletion
 *           example: false
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the bank details were created
 *           example: 2025-12-01T10:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: Timestamp when the bank details were last updated
 *           example: 2025-12-01T11:00:00.000Z
 */
const mongoose = require('mongoose');

const bankDetailsSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  accountNumber: {
    type: String,
    required: true,
    unique: true,
  },
  accountHolderName: {
    type: String,
    required: true,
  },
  ifscCode: {
    type: String,
    required: true,
  },
  bankName: {
    type: String,
    required: true,
  },
  branchName: {
    type: String,
    required: false,
  },
  isDefault: {
    type: Boolean,
    default: false,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  isDeleted: {
    type: Boolean,
    default: false,
  },
});

const BankDetails = mongoose.model('BankDetails', bankDetailsSchema);

module.exports = BankDetails;
