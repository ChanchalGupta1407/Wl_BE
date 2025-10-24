const Referral = require('../models/Referral');
const User = require('../models/user'); // Assuming a User model exists
const Entity = require('../models/entity'); // Assuming an Entity model exists
const mongoose = require('mongoose');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Creates a new referral entry in the system, typically when an entity registers using a referral code.
 * @route POST /api/referrals
 * @param {object} req - The request object containing referrerId, referredEntityId, and referralCodeUsed.
 * @param {object} res - The response object.
 */
exports.createReferral = asyncErrorHandler(async (req, res) => {
  const { referrerId, referredEntityId, referralCodeUsed } = req.body;

  const validationError = validateRequiredFields(req.body, [
    'referrerId',
    'referredEntityId',
    'referralCodeUsed',
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(referrerId) || !isValidObjectId(referredEntityId)) {
    return error(res, 400, 'Invalid Referrer ID or Referred Entity ID.');
  }

  const referrer = await User.findById(referrerId);
  if (!referrer) {
    return error(res, 404, 'Referrer not found.');
  }

  const referredEntity = await Entity.findById(referredEntityId);
  if (!referredEntity) {
    return error(res, 404, 'Referred entity not found.');
  }

  const referral = new Referral({
    referrer: referrerId,
    referredEntity: referredEntityId,
    referralCodeUsed,
  });

  await referral.save();
  success(res, 201, 'Referral created successfully', { referral });
});

exports.generateReferralCode = asyncErrorHandler(async (req, res) => {
  // Placeholder for generating a referral code
  success(res, 200, 'Referral code generated (placeholder)', { code: 'GENERATED_CODE' });
});

/**
 * @description Retrieves all referral entries. Can be filtered to show referrals made by a specific referrer.
 * Accessible by administrators to view all referrals, or by referral partners to view their own referrals.
 * @route GET /api/referrals
 * @param {object} req - The request object, optionally containing a 'referrerId' query parameter.
 * @param {object} res - The response object.
 */
exports.getReferralStats = asyncErrorHandler(async (req, res) => {
  const { referrerId } = req.query;
  let query = {};
  if (referrerId) {
    if (!isValidObjectId(referrerId)) {
      return error(res, 400, 'Invalid Referrer ID.');
    }
    query.referrer = referrerId;
  }
  const referrals = await Referral.find(query)
    .populate('referrer', 'name email')
    .populate('referredEntity', 'name');
  success(res, 200, 'Referrals fetched successfully', { referrals });
});

/**
 * @description Retrieves a single referral entry by its unique ID.
 * @route GET /api/referrals/:id
 * @param {object} req - The request object containing the ID of the referral entry.
 * @param {object} res - The response object.
 */
exports.getReferralById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Referral ID.');
  }

  const referral = await Referral.findById(id)
    .populate('referrer', 'name email')
    .populate('referredEntity', 'name');
  if (!referral) {
    return error(res, 404, 'Referral not found');
  }
  success(res, 200, 'Referral fetched successfully', { referral });
});

/**
 * @description Updates the status of a referral (e.g., 'Approved', 'Rejected') along with earnings and payout status.
 * This is typically an administrative action.
 * @route PUT /api/referrals/:id/status
 * @param {object} req - The request object containing the ID of the referral and the updated status, earnings, and payoutStatus.
 * @param {object} res - The response object.
 */
exports.updateReferralStatus = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { status, earnings, payoutStatus } = req.body;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Referral ID.');
  }

  const referral = await Referral.findByIdAndUpdate(
    id,
    { status, earnings, payoutStatus },
    { new: true, runValidators: true },
  )
    .populate('referrer', 'name email')
    .populate('referredEntity', 'name');

  if (!referral) {
    return error(res, 404, 'Referral not found');
  }
  success(res, 200, 'Referral updated successfully', { referral });
});

/**
 * @description Calculates and retrieves the total approved earnings for a specific referrer.
 * @route GET /api/referrals/earnings/:referrerId
 * @param {object} req - The request object containing the ID of the referrer.
 * @param {object} res - The response object.
 */
exports.getReferrerEarnings = asyncErrorHandler(async (req, res) => {
  const { referrerId } = req.params;

  if (!isValidObjectId(referrerId)) {
    return error(res, 400, 'Invalid Referrer ID.');
  }

  const totalEarnings = await Referral.aggregate([
    {
      $match: {
        referrer: mongoose.Types.ObjectId(referrerId),
        status: 'Approved',
      },
    },
    { $group: { _id: '$referrer', total: { $sum: '$earnings' } } },
  ]);

  success(res, 200, 'Referrer earnings fetched successfully', {
    totalEarnings: totalEarnings[0] ? totalEarnings[0].total : 0,
  });
});

/**
 * @description Allows a referrer to request a payout of their accumulated earnings.
 * This action typically triggers an internal notification or process for administrators to review and process the payout.
 * @route POST /api/referrals/request-payout
 * @param {object} req - The request object containing the 'referrerId'.
 * @param {object} res - The response object.
 */
exports.requestPayout = asyncErrorHandler(async (req, res) => {
  const { referrerId } = req.body;

  if (!isValidObjectId(referrerId)) {
    return error(res, 400, 'Invalid Referrer ID.');
  }

  // In a real application, this would trigger a notification to an admin
  // or add an entry to a payout request queue.

  success(res, 200, 'Payout request submitted successfully.');
});

/**
 * @description Deletes a referral entry by its ID. This is typically an administrative action.
 * @route DELETE /api/referrals/:id
 * @param {object} req - The request object containing the ID of the referral to delete.
 * @param {object} res - The response object.
 */
exports.deleteReferral = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Referral ID.');
  }

  const referral = await Referral.findByIdAndDelete(id);
  if (!referral) {
    return error(res, 404, 'Referral not found');
  }
  success(res, 200, 'Referral deleted successfully');
});
