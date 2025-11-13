const Referral = require('../models/referral');
const User = require('../models/user');
const Entity = require('../models/entity');
const mongoose = require('mongoose');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields } = require('../utils/validationHelpers');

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
  // Generate a random 8-character alphanumeric code
  const code = Math.random().toString(36).substring(2, 10).toUpperCase();
  
  // Save the generated code to the user's profile
  const user = await User.findByIdAndUpdate(
    req.user._id,
    { referralCode: code },
    { new: true, runValidators: true }
  );
  
  if (!user) {
    return error(res, 404, 'User not found');
  }
  
  success(res, 200, 'Referral code generated successfully', { code });
});

/**
 * @description Applies a referral code to an entity's account
 * @route POST /api/referral/apply
 * @access Private
 */
exports.applyReferralCode = asyncErrorHandler(async (req, res) => {
  const { referralCode } = req.body;
  // const { _id: userId } = req.user;
  
  if (!referralCode) {
    return error(res, 400, 'Referral code is required');
  }
  
  // Find the referrer by their referral code
  const referrer = await User.findOne({ referralCode });
  if (!referrer) {
    return error(res, 404, 'Invalid referral code');
  }
  
  // // Check if user has already used a referral code
  // const existingReferral = await Referral.findOne({ referredEntity: userId });
  // if (existingReferral) {
  //   return error(res, 400, 'You have already used a referral code');
  // }
  
  // Create a new referral record
  // const referral = new Referral({
  //   referrer: referrer._id,
  //   referredEntity: userId,
  //   referralCodeUsed: referralCode,
  //   status: 'active'
  // });
  
  // await referral.save();
  
  // Update the referred entity's account with any benefits
  // (e.g., bonus credits, discounts, etc.)
  
  success(res, 201, 'Referral code applied successfully', { });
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
    query.referrer = referrerId;
  }
  
  const [totalReferrals, activeReferrals, pendingPayouts] = await Promise.all([
    Referral.countDocuments(query),
    Referral.countDocuments({ ...query, status: 'active' }),
    Referral.countDocuments({ ...query, payoutStatus: 'pending' })
  ]);

  success(res, 200, 'Referral stats fetched successfully', {
    totalReferrals,
    activeReferrals,
    pendingPayouts
  });
});

exports.getAllReferrals = asyncErrorHandler(async (req, res) => {
    const { referrerId, status, fromDate, toDate, entity_name, entity_audit_status } = req.query;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;
    const query = {};

    if (referrerId) {
        query.referrer = referrerId;
    }
    if (status) {
        query.status = status;
    }
    if (fromDate) {
        query.referredAt = { ...(query.referredAt || {}), $gte: new Date(fromDate) };
    }
    if (toDate) {
        query.referredAt = { ...(query.referredAt || {}), $lte: new Date(toDate) };
    }

    let entityIds = [];
    if (entity_name || entity_audit_status) {
        const entityQuery = {};
        if (entity_name) {
            entityQuery.name = { $regex: entity_name, $options: 'i' };
        }
        if (entity_audit_status) {
            entityQuery.audit_status = entity_audit_status;
        }
        const entities = await Entity.find(entityQuery).select('_id');
        entityIds = entities.map(entity => entity._id);

        if (entityIds.length === 0) {
            // If no entities match the criteria, return an empty array of referrals
            return success(res, 200, 'Referrals fetched successfully', { data: [], pagination: { total: 0, totalPages: 0, currentPage: page, itemsPerPage: limit } });
        }
        query.referredEntity = { $in: entityIds };
    }
                                                                                                                                                                    
    const [referrals, total] = await Promise.all([
        Referral.find(query)
            .populate('referrer', 'name email')
            .populate('referredEntity', 'name email audit_status') // Populate audit_status as well
            .skip(skip)
            .limit(limit)
            .lean(),
        Referral.countDocuments(query),
    ]);

    const totalPages = Math.ceil(total / limit);
                                                                                                                                                                    
    success(res, 200, 'Referrals fetched successfully', {
        data: referrals,
        pagination: {
            total,
            totalPages,
            currentPage: page,
            itemsPerPage: limit,
            hasNextPage: page < totalPages,
            hasPreviousPage: page > 1,
        },
    });
});
/**
 * @description Retrieves a single referral entry by its unique ID.
 * @route GET /api/referrals/:id
 * @param {object} req - The request object containing the ID of the referral entry.
 * @param {object} res - The response object.
 */
exports.getReferralById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const referral = await Referral.findById(id)
    .populate('referrer', 'name email')
    .populate('referredEntity', 'name');
  if (!referral) {
    return error(res, 404, 'Referral not found');
  }
  success(res, 200, 'Referral fetched successfully', { referral });
});

exports.getReferrerEarnings = asyncErrorHandler(async (req, res) => {
    const { referrerId } = req.params;
    
    const referrals = await Referral.find({ referrer: referrerId, status: 'completed' })
        .populate('referredEntity', 'name email');
    
    const totalEarnings = referrals.reduce((sum, ref) => sum + (ref.earnings || 0), 0);
    const pendingPayouts = referrals
        .filter(ref => ref.payoutStatus === 'pending')
        .reduce((sum, ref) => sum + (ref.earnings || 0), 0);
    
    success(res, 200, 'Earnings fetched successfully', {
        totalEarnings,
        pendingPayouts,
        completedReferrals: referrals.length,
        referrals
    });
});

// Request payout
exports.requestPayout = asyncErrorHandler(async (req, res) => {
    const { referrerId } = req.body;
    
    // Find all pending payouts for this referrer
    const pendingPayouts = await Referral.find({
        referrer: referrerId,
        status: 'completed',
        payoutStatus: 'pending'
    });
    
    if (pendingPayouts.length === 0) {
        return error(res, 400, 'No pending payouts found');
    }
    
    // Update all pending payouts to requested status
    await Referral.updateMany(
        { _id: { $in: pendingPayouts.map(p => p._id) } },
        { $set: { payoutStatus: 'requested', payoutRequestDate: new Date() } }
    );
    
    success(res, 200, 'Payout request submitted successfully', {
        totalAmount: pendingPayouts.reduce((sum, p) => sum + (p.earnings || 0), 0),
        totalReferrals: pendingPayouts.length
    });
});

// Delete referral
exports.deleteReferral = asyncErrorHandler(async (req, res) => {
    const { id } = req.params;
    
    const referral = await Referral.findByIdAndDelete(id);
    if (!referral) {
        return error(res, 404, 'Referral not found');
    }
    
    success(res, 200, 'Referral deleted successfully');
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

  const updateFields = {};
  if (status) updateFields.status = status;
  if (earnings !== undefined) updateFields.earnings = earnings;
  if (payoutStatus) updateFields.payoutStatus = payoutStatus;

  const referral = await Referral.findByIdAndUpdate(
    id,
    updateFields,
    { new: true, runValidators: true }
  ).populate('referrer', 'name email').populate('referredEntity', 'name email');

  if (!referral) {
    return error(res, 404, 'Referral not found');
  }

  success(res, 200, 'Referral updated successfully', { data: referral });
});

exports.getEntitiesByReferralPartner = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id; // Assuming req.user._id contains the authenticated referral partner's ID
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const { fromDate, toDate, search, status } = req.query;
  const query = { referredBy: userId };

  if (fromDate) {
    query.createdAt = { ...(query.createdAt || {}), $gte: new Date(fromDate) };
  }
  if (toDate) {
    query.createdAt = { ...(query.createdAt || {}), $lte: new Date(toDate) };
  }
  if (search) {
    query.name = { $regex: search, $options: 'i' };
  }
  if (status) {
    query.audit_status = status;
  }

  const [entities, total] = await Promise.all([
    Entity.find(query)
      .populate('referralId') // Populate the referral document
      .skip(skip)
      .limit(limit)
      .lean(),
    Entity.countDocuments(query),
  ]);

  const formattedEntities = entities.map(entity => ({
    ...entity,
    referredOn: entity.createdAt, // For frontend compatibility
    audit_status: entity.audit_status, // For frontend compatibility
    onboardingCharge: entity.referralId ? entity.referralId.onboardingCharge : 0,
    earnings: entity.referralId ? entity.referralId.earnings : 0,
    referralStatus: entity.referralId ? entity.referralId.status : 'N/A',
  }));

  const totalPages = Math.ceil(total / limit);

  success(res, 200, 'Entities fetched successfully for referral partner', {
    data: formattedEntities,
    pagination: {
      total,
      totalPages,
      currentPage: page,
      itemsPerPage: limit,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  });
});

