const mongoose = require('mongoose');
const CommissionRule = require('../models/commissionRule');
const PlatformRevenueTransaction = require('../models/platformRevenueTransaction');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { simulateCommission } = require('../services/commissionService');

// ─────────────────────────────────────────────────────────────────
// Commission Rules — CRUD
// ─────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/commission-rules
 * List all commission rules with optional filters.
 * Query params: ruleType, systemType, venueTier, entityId, isActive
 */
exports.listRules = asyncErrorHandler(async (req, res) => {
  const { ruleType, systemType, venueTier, entityId, isActive } = req.query;

  const filter = {};
  if (ruleType) filter.ruleType = ruleType;
  if (systemType) filter.systemType = systemType;
  if (venueTier) filter.venueTier = venueTier;
  if (entityId) filter.entityId = new mongoose.Types.ObjectId(entityId);
  if (isActive !== undefined) filter.isActive = isActive === 'true';

  const rules = await CommissionRule.find(filter)
    .populate('entityId', 'name venueTier')
    .populate('createdBy', 'name email')
    .sort({ ruleType: 1, createdAt: -1 });

  return success(res, 200, 'Commission rules fetched', { rules, count: rules.length });
});

/**
 * GET /api/admin/commission-rules/:id
 * Get a single rule by ID.
 */
exports.getRuleById = asyncErrorHandler(async (req, res) => {
  const rule = await CommissionRule.findById(req.params.id)
    .populate('entityId', 'name venueTier')
    .populate('createdBy', 'name email');

  if (!rule) return error(res, 404, 'Commission rule not found');
  return success(res, 200, 'Commission rule fetched', { rule });
});

/**
 * POST /api/admin/commission-rules
 * Create a new commission rule.
 */
exports.createRule = asyncErrorHandler(async (req, res) => {
  const {
    name,
    ruleType,
    systemType,
    venueTier,
    entityId,
    calculationType,
    baseVariable,
    percentageValue,
    fixedFee,
    subscriptionSubsidyRate,
    isActive,
    notes,
  } = req.body;

  // Prevent conflicting active rules of the same scope
  const existingFilter = { ruleType, systemType, isActive: true };
  if (ruleType === 'EntitySpecific') existingFilter.entityId = entityId;
  if (ruleType === 'Tier') existingFilter.venueTier = venueTier;

  const existingRule = await CommissionRule.findOne(existingFilter);
  if (existingRule) {
    return error(
      res,
      409,
      `An active ${ruleType} rule for this scope already exists (ID: ${existingRule._id}). Deactivate it first.`,
    );
  }

  const rule = await CommissionRule.create({
    name,
    ruleType,
    systemType,
    venueTier: venueTier || null,
    entityId: entityId || null,
    calculationType,
    baseVariable,
    percentageValue: percentageValue || 0,
    fixedFee: fixedFee || 0,
    subscriptionSubsidyRate: subscriptionSubsidyRate || 0,
    isActive: isActive !== undefined ? isActive : true,
    notes,
    createdBy: req.user._id,
  });

  return success(res, 201, 'Commission rule created', { rule });
});

/**
 * PUT /api/admin/commission-rules/:id
 * Update an existing commission rule.
 */
exports.updateRule = asyncErrorHandler(async (req, res) => {
  const rule = await CommissionRule.findById(req.params.id);
  if (!rule) return error(res, 404, 'Commission rule not found');

  const allowedFields = [
    'name',
    'calculationType',
    'baseVariable',
    'percentageValue',
    'fixedFee',
    'subscriptionSubsidyRate',
    'isActive',
    'notes',
    'ruleType',
    'venueTier',
    'entityId',
    'systemType',
  ];

  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      if (req.body[field] === '' && (field === 'entityId' || field === 'venueTier')) {
        rule[field] = null;
      } else {
        rule[field] = req.body[field];
      }
    }
  });

  await rule.save();
  return success(res, 200, 'Commission rule updated', { rule });
});

/**
 * DELETE /api/admin/commission-rules/:id
 * Soft-deactivate (not hard delete) a commission rule.
 * Hard deletes are intentionally blocked to preserve audit history.
 */
exports.deactivateRule = asyncErrorHandler(async (req, res) => {
  const rule = await CommissionRule.findById(req.params.id);
  if (!rule) return error(res, 404, 'Commission rule not found');
  if (!rule.isActive) return error(res, 400, 'Rule is already inactive');

  rule.isActive = false;
  await rule.save();

  return success(res, 200, 'Commission rule deactivated', { rule });
});

// ─────────────────────────────────────────────────────────────────
// Simulation (Admin Formula Testing)
// ─────────────────────────────────────────────────────────────────

/**
 * POST /api/admin/commission-rules/simulate
 * Simulate a commission calculation without writing to the database.
 *
 * Body: { entityId, systemType, grossAmount (INR), discountAmount (INR), pgFee (INR) }
 */
exports.simulateRule = asyncErrorHandler(async (req, res) => {
  const {
    entityId,
    systemType,
    grossAmount,
    discountAmount = 0,
    pgFee = 0,
    subscriptionHours = 0,
  } = req.body;

  if (!entityId || !systemType || grossAmount == null) {
    return error(res, 400, 'entityId, systemType, and grossAmount are required');
  }
  if (!['Booking', 'FoodOrder'].includes(systemType)) {
    return error(res, 400, 'systemType must be Booking or FoodOrder');
  }

  // Convert INR to paise for the service
  const result = await simulateCommission({
    entityId,
    systemType,
    grossAmount: Math.round(grossAmount * 100),
    discountAmount: Math.round(discountAmount * 100),
    pgFee: Math.round(pgFee * 100),
    subscriptionHours: Number(subscriptionHours),
  });

  // Convert paise back to INR for the response
  return success(res, 200, 'Commission simulation complete', {
    appliedRule: result.appliedRule,
    inputs: {
      grossAmount: `₹${grossAmount}`,
      discountAmount: `₹${discountAmount}`,
      pgFee: `₹${pgFee}`,
    },
    baseAmount: `₹${(result.baseAmount / 100).toFixed(2)}`,
    platformCommission: `₹${(result.platformCommission / 100).toFixed(2)}`,
    entityPayout: `₹${(result.entityPayout / 100).toFixed(2)}`,
    subsidyPayout: result.subsidyPayout ? `₹${(result.subsidyPayout / 100).toFixed(2)}` : null,
    breakdown: result.breakdown,
  });
});

// ─────────────────────────────────────────────────────────────────
// Platform Revenue Ledger
// ─────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/platform-revenue
 * View the platform revenue ledger with pagination and filters.
 * Query params: entityId, sourceType, startDate, endDate, page, limit
 */
exports.getPlatformRevenue = asyncErrorHandler(async (req, res) => {
  const {
    entityId,
    sourceType,
    isSubsidyPayment,
    hasShortfall,
    startDate,
    endDate,
    page = 1,
    limit = 50,
  } = req.query;

  const filter = {};
  if (entityId) filter.entityId = new mongoose.Types.ObjectId(entityId);
  if (sourceType) filter.sourceType = sourceType;
  if (isSubsidyPayment !== undefined) filter.isSubsidyPayment = isSubsidyPayment === 'true';
  // Finance view: rows where a refund clawback could not be fully funded from the entity's
  // wallet, i.e. money the platform is still owed.
  if (hasShortfall === 'true') filter.reversalShortfall = { $gt: 0 };
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) filter.createdAt.$lte = new Date(endDate);
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [records, total, [totals], dailyBreakdownRaw] = await Promise.all([
    PlatformRevenueTransaction.find(filter)
      .populate('entityId', 'name venueTier')
      .populate('commissionRuleId', 'name ruleType calculationType')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    PlatformRevenueTransaction.countDocuments(filter),
    // Aggregate totals for the current filter
    PlatformRevenueTransaction.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          totalGross: { $sum: '$grossAmount' },
          totalCommission: { $sum: '$platformCommission' },
          totalEntityPayouts: { $sum: '$entityPayout' },
          totalSubsidies: {
            $sum: { $cond: ['$isSubsidyPayment', '$entityPayout', 0] },
          },
          // Capture-time amounts above are immutable, so refunds have to be netted off here
          // or the ledger overstates what the platform actually kept.
          totalReversedCommission: { $sum: '$reversedCommission' },
          totalReversedPayouts: { $sum: '$reversedPayout' },
          totalShortfall: { $sum: '$reversalShortfall' },
        },
      },
    ]),
    // Commission earned per day for the current filter (subsidy rows already carry
    // platformCommission = 0, so they contribute nothing here).
    PlatformRevenueTransaction.aggregate([
      { $match: filter },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          commission: { $sum: '$platformCommission' },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 31 }, // safety cap when no date filter is applied
    ]),
  ]);

  return success(res, 200, 'Platform revenue ledger fetched', {
    records,
    pagination: {
      total,
      page: Number(page),
      limit: Number(limit),
      pages: Math.ceil(total / Number(limit)),
    },
    dailyBreakdown: dailyBreakdownRaw.map((d) => ({
      date: d._id,
      commissionINR: (d.commission / 100).toFixed(2),
    })),
    summary: totals
      ? {
          totalGrossINR: (totals.totalGross / 100).toFixed(2),
          totalCommissionINR: (totals.totalCommission / 100).toFixed(2),
          totalEntityPayoutsINR: (totals.totalEntityPayouts / 100).toFixed(2),
          totalSubsidiesINR: (totals.totalSubsidies / 100).toFixed(2),
          totalReversedCommissionINR: (totals.totalReversedCommission / 100).toFixed(2),
          totalReversedPayoutsINR: (totals.totalReversedPayouts / 100).toFixed(2),
          // Clawbacks the entity wallet could not fund — outstanding platform exposure.
          totalShortfallINR: (totals.totalShortfall / 100).toFixed(2),
          // What the platform actually kept once refunds are netted off.
          netCommissionINR: (
            (totals.totalCommission - totals.totalReversedCommission) /
            100
          ).toFixed(2),
        }
      : null,
  });
});
