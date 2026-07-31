const mongoose = require('mongoose');
const CommissionRule = require('../models/commissionRule');
const PlatformRevenueTransaction = require('../models/platformRevenueTransaction');
const Entity = require('../models/entity');
const WalletTransaction = require('../models/walletTransaction');
const logger = require('../utils/logger');

/**
 * Resolves the best active CommissionRule for a given entity and system type.
 *
 * Resolution Priority:
 *   1. EntitySpecific rule for this exact entity + systemType (or 'All')
 *   2. Tier rule matching entity.venueTier + systemType (or 'All')
 *   3. Global rule + systemType (or 'All')
 *
 * @param {string} entityId
 * @param {'Booking'|'FoodOrder'} systemType
 * @param {string} [venueTier] - Pre-fetched tier to avoid extra DB call
 * @returns {Promise<CommissionRule|null>}
 */
const resolveCommissionRule = async (entityId, systemType, venueTier = null) => {
  const systemTypeFilter = { $in: [systemType, 'All'] };

  // 1. Entity-specific rule
  const entityRule = await CommissionRule.findOne({
    ruleType: 'EntitySpecific',
    entityId: new mongoose.Types.ObjectId(entityId),
    systemType: systemTypeFilter,
    isActive: true,
  });
  if (entityRule) return entityRule;

  // 2. Tier rule — fetch tier if not provided
  const tier = venueTier || (await Entity.findById(entityId).select('venueTier').lean())?.venueTier;
  if (tier) {
    const tierRule = await CommissionRule.findOne({
      ruleType: 'Tier',
      venueTier: tier,
      systemType: systemTypeFilter,
      isActive: true,
    });
    if (tierRule) return tierRule;
  }

  // 3. Global rule
  const globalRule = await CommissionRule.findOne({
    ruleType: 'Global',
    systemType: systemTypeFilter,
    isActive: true,
  });

  return globalRule || null;
};

/**
 * Calculates the commission and entity payout for a transaction.
 *
 * @param {Object} params
 * @param {string}  params.entityId
 * @param {'Booking'|'FoodOrder'} params.systemType
 * @param {number}  params.grossAmount     - Total amount paid, in paise
 * @param {number}  [params.discountAmount=0] - Promo/credit discount applied, in paise
 * @param {number}  [params.pgFee=0]       - Payment gateway fee, in paise
 * @param {string}  [params.venueTier]     - Pre-fetched tier (optional optimisation)
 *
 * @returns {Promise<{
 *   platformCommission: number,
 *   entityPayout: number,
 *   baseAmount: number,
 *   appliedRuleId: ObjectId|null,
 *   calculationType: string,
 *   baseVariable: string,
 *   percentageApplied: number,
 *   fixedFeeApplied: number,
 *   skipReason: string|null
 * }>}
 */
const calculateCommission = async ({
  entityId,
  systemType,
  grossAmount,
  discountAmount = 0,
  pgFee = 0,
  venueTier = null,
}) => {
  // Safe defaults
  const gross = Math.round(grossAmount) || 0;
  const discount = Math.round(discountAmount) || 0;
  const pg = Math.round(pgFee) || 0;

  // Zero-amount transaction — nothing to commission
  if (gross <= 0) {
    return {
      platformCommission: 0,
      entityPayout: 0,
      baseAmount: 0,
      appliedRuleId: null,
      calculationType: 'none',
      baseVariable: 'none',
      percentageApplied: 0,
      fixedFeeApplied: 0,
      skipReason: 'zero_amount',
    };
  }

  const rule = await resolveCommissionRule(entityId, systemType, venueTier);

  if (!rule) {
    logger.warn(
      `[CommissionService] No active rule found for entity ${entityId}, systemType ${systemType}. Defaulting to 0% commission.`,
    );
    return {
      platformCommission: 0,
      entityPayout: gross,
      baseAmount: gross,
      appliedRuleId: null,
      calculationType: 'none',
      baseVariable: 'none',
      percentageApplied: 0,
      fixedFeeApplied: 0,
      skipReason: 'no_rule_found',
    };
  }

  // Determine the base amount the rule applies to
  let baseAmount;
  switch (rule.baseVariable) {
    case 'net_paid':
      baseAmount = Math.max(0, gross - discount);
      break;
    case 'post_gateway':
      baseAmount = Math.max(0, gross - discount - pg);
      break;
    case 'gross_total':
    default:
      baseAmount = gross;
  }

  // Calculate commission
  let rawCommission = 0;
  switch (rule.calculationType) {
    case 'percentage':
      rawCommission = Math.round((baseAmount * rule.percentageValue) / 100);
      break;
    case 'fixed':
      rawCommission = rule.fixedFee;
      break;
    case 'mixed':
      rawCommission =
        Math.round((baseAmount * rule.percentageValue) / 100) + rule.fixedFee;
      break;
    default:
      rawCommission = 0;
  }

  // Commission can never exceed the base amount
  const platformCommission = Math.min(rawCommission, baseAmount);
  const entityPayout = gross - platformCommission;

  logger.info(
    `[CommissionService] Entity ${entityId} | Rule: ${rule.name} (${rule._id}) | Gross: ${gross} | Commission: ${platformCommission} | Payout: ${entityPayout}`,
  );

  return {
    platformCommission,
    entityPayout,
    baseAmount,
    appliedRuleId: rule._id,
    calculationType: rule.calculationType,
    baseVariable: rule.baseVariable,
    percentageApplied: rule.percentageValue || 0,
    fixedFeeApplied: rule.fixedFee || 0,
    skipReason: null,
  };
};

/**
 * Returns the flat subsidy the platform pays an entity for a subscription-covered (₹0) booking.
 *
 * @param {string} entityId
 * @param {'Booking'|'FoodOrder'} systemType
 * @param {string} [venueTier]
 * @param {number} [durationHours=1]
 * @returns {Promise<{ subsidyAmount: number, appliedRuleId: ObjectId|null }>}
 */
const calculateSubscriptionSubsidy = async ({ entityId, systemType, venueTier = null, durationHours = 1 }) => {
  const rule = await resolveCommissionRule(entityId, systemType, venueTier);

  if (!rule || !rule.subscriptionSubsidyRate) {
    logger.info(
      `[CommissionService] No subsidy rule for entity ${entityId}. Entity receives ₹0 for sub-covered booking.`,
    );
    return { subsidyAmount: 0, appliedRuleId: rule?._id || null };
  }

  const multiplier = Math.max(0, durationHours);

  return {
    subsidyAmount: Math.round(rule.subscriptionSubsidyRate * multiplier),
    appliedRuleId: rule._id,
  };
};

/**
 * Creates a PlatformRevenueTransaction record AND credits the entity's walletBalance.
 * Must be called INSIDE a Mongoose session/transaction.
 *
 * @param {Object} params
 * @param {'Booking'|'FoodOrder'} params.sourceType
 * @param {ObjectId} params.sourceId         - Booking or FoodOrder _id
 * @param {ObjectId} [params.paymentTransactionId]
 * @param {ObjectId} params.entityId
 * @param {Object}  params.commissionResult  - Result of calculateCommission or calculateSubscriptionSubsidy
 * @param {number}  params.grossAmount       - In paise
 * @param {boolean} [params.isSubsidyPayment=false]
 * @param {string|null} [params.skipReason=null]
 * @param {ClientSession} params.session     - Mongoose session
 * @returns {Promise<PlatformRevenueTransaction>}
 */
const applyCommissionAndCreditEntity = async ({
  sourceType,
  sourceId,
  paymentTransactionId,
  entityId,
  commissionResult,
  grossAmount,
  isSubsidyPayment = false,
  skipReason = null,
  session,
  existingWalletTransactionId = null,
}) => {
  const {
    platformCommission = 0,
    entityPayout = 0,
    baseAmount = 0,
    appliedRuleId = null,
    calculationType = 'none',
    baseVariable = 'none',
    percentageApplied = 0,
    fixedFeeApplied = 0,
  } = commissionResult;

  // 1. Create the platform revenue ledger entry
  const [revenueRecord] = await PlatformRevenueTransaction.create(
    [
      {
        sourceType,
        sourceId,
        paymentTransactionId: paymentTransactionId || null,
        entityId,
        commissionRuleId: appliedRuleId,
        grossAmount: Math.round(grossAmount),
        baseAmount: Math.round(baseAmount),
        platformCommission: Math.round(platformCommission),
        entityPayout: Math.round(entityPayout),
        calculationType,
        baseVariable,
        percentageApplied,
        fixedFeeApplied,
        isSubsidyPayment,
        skipReason,
        status: 'pending',
      },
    ],
    { session },
  );

  // 2. Create or Update a WalletTransaction record (only if entity receives something)
  if (existingWalletTransactionId) {
    // If an existing wallet transaction is provided (e.g. from QR Payment), update it
    await WalletTransaction.findByIdAndUpdate(
      existingWalletTransactionId,
      {
        $set: {
          amount: Math.round(entityPayout), // update amount to the actual payout
          platformRevenueTransactionId: revenueRecord._id,
          commissionRuleId: appliedRuleId,
          status: 'completed'
        }
      },
      { session }
    );

    // 3. Increment entity walletBalance atomically
    if (entityPayout > 0) {
      await Entity.findByIdAndUpdate(
        entityId,
        { $inc: { walletBalance: Math.round(entityPayout) } },
        { session }
      );
    }
  } else if (entityPayout > 0) {
    // Standard flow (e.g. Booking, FoodOrder) where we create a new wallet transaction
    await WalletTransaction.create(
      [
        {
          entityId,
          amount: Math.round(entityPayout), // in paise
          type: 'purchase',
          status: 'completed',
          platformRevenueTransactionId: revenueRecord._id,
          commissionRuleId: appliedRuleId,
        },
      ],
      { session },
    );

    // 3. Increment entity walletBalance atomically
    await Entity.findByIdAndUpdate(
      entityId,
      { $inc: { walletBalance: Math.round(entityPayout) } },
      { session },
    );
  }

  return revenueRecord;
};

/**
 * Simulates a commission calculation without writing to the database.
 * Used by the admin `/simulate` endpoint.
 *
 * @param {Object} params - Same as calculateCommission
 * @returns {Promise<Object>} Full breakdown for display
 */
const simulateCommission = async (params) => {
  const { entityId, systemType, grossAmount, discountAmount = 0, pgFee = 0, subscriptionHours = 0 } = params;

  const rule = await resolveCommissionRule(entityId, systemType);
  const result = await calculateCommission(params);

  const breakdownParts = [];
  if (rule) {
    if (rule.calculationType === 'percentage' || rule.calculationType === 'mixed') {
      breakdownParts.push(
        `${rule.percentageValue}% of ₹${result.baseAmount / 100} (${rule.baseVariable}) = ₹${Math.round((result.baseAmount * rule.percentageValue) / 100) / 100}`,
      );
    }
    if (rule.calculationType === 'fixed' || rule.calculationType === 'mixed') {
      breakdownParts.push(`Fixed fee = ₹${rule.fixedFee / 100}`);
    }
  }

  let subsidyResult = null;
  if (subscriptionHours > 0) {
    subsidyResult = await calculateSubscriptionSubsidy({
      entityId,
      systemType,
      durationHours: subscriptionHours,
    });
    breakdownParts.push(`Subscription Subsidy (${subscriptionHours} hrs @ ₹${(rule?.subscriptionSubsidyRate || 0) / 100}/hr) = ₹${(subsidyResult.subsidyAmount / 100).toFixed(2)}`);
  }

  return {
    appliedRule: rule
      ? { _id: rule._id, name: rule.name, ruleType: rule.ruleType }
      : null,
    inputs: {
      grossAmount,
      discountAmount,
      pgFee,
    },
    baseAmount: result.baseAmount,
    platformCommission: result.platformCommission,
    entityPayout: result.entityPayout,
    subsidyPayout: subsidyResult ? subsidyResult.subsidyAmount : 0,
    breakdown: breakdownParts.join(' + ') || result.skipReason || 'No commission (no rule found)',
  };
};

module.exports = {
  resolveCommissionRule,
  calculateCommission,
  calculateSubscriptionSubsidy,
  applyCommissionAndCreditEntity,
  simulateCommission,
};
