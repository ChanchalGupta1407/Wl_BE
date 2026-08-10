const mongoose = require('mongoose');
const PlatformRevenueTransaction = require('../models/platformRevenueTransaction');
const WalletTransaction = require('../models/walletTransaction');
const Entity = require('../models/entity');
const logger = require('../utils/logger');

/**
 * Take back as much of `target` paise as the entity's wallet can fund.
 *
 * The entity may have already cashed out, so a plain $inc would drive walletBalance
 * negative — which the schema forbids (min: 0) and which would then make every
 * entity.save() throw, since Mongoose validates init-state paths on save. Instead we take
 * what is there and record the rest as a shortfall.
 *
 * Both updates are conditional so a cashout completing concurrently cannot be double-spent.
 *
 * @returns {Promise<{ recovered: number, shortfall: number }>} paise
 */
const debitEntityWallet = async (entityId, target, session) => {
  if (target <= 0) return { recovered: 0, shortfall: 0 };

  const debited = await Entity.findOneAndUpdate(
    { _id: entityId, walletBalance: { $gte: target } },
    { $inc: { walletBalance: -target } },
    { new: true, session },
  );

  if (debited) return { recovered: target, shortfall: 0 };

  // Not enough to cover it — take whatever is available.
  const current = await Entity.findById(entityId).select('walletBalance').session(session).lean();
  const available = Math.max(0, current?.walletBalance || 0);

  if (available === 0) return { recovered: 0, shortfall: target };

  const partial = await Entity.findOneAndUpdate(
    { _id: entityId, walletBalance: { $gte: available } },
    { $inc: { walletBalance: -available } },
    { new: true, session },
  );

  // Lost the race to a concurrent cashout — recover nothing rather than overdraw.
  const recovered = partial ? available : 0;
  return { recovered, shortfall: target - recovered };
};

/**
 * Reverse a single PlatformRevenueTransaction row.
 * Assumes the caller has already decided this row should be reversed at `pct`.
 */
const reverseOneRecord = async ({ record, pct, reason, refundId, session }) => {
  // All figures below are PAISE. PlatformRevenueTransaction stores paise; booking.total_price
  // and order.finalAmount are RUPEES. Never mix them here — that is a 100x bug.
  const reversedGross = Math.round((record.grossAmount * pct) / 100);
  const reversedCommission = Math.round((record.platformCommission * pct) / 100);

  // A subsidy row has grossAmount 0 (the platform, not the customer, funded the payout),
  // so derive its payout directly instead of from gross.
  const reversedPayout = record.isSubsidyPayment
    ? Math.round((record.entityPayout * pct) / 100)
    : // Subtract rather than round separately, so gross = commission + payout stays exact.
      reversedGross - reversedCommission;

  if (reversedPayout <= 0 && reversedCommission <= 0) return null;

  // Compare-and-set on reversedAt is the idempotency gate. It matches documents where the
  // field is absent too, so rows written before this feature need no backfill.
  const claimed = await PlatformRevenueTransaction.findOneAndUpdate(
    { _id: record._id, reversedAt: null },
    {
      $set: {
        reversedAt: new Date(),
        reversalPercentage: pct,
        reversedCommission: Math.max(0, reversedCommission),
        reversedPayout: Math.max(0, reversedPayout),
        reversalReason: reason,
        status: pct >= 100 ? 'reversed' : 'partially_reversed',
      },
    },
    { new: true, session },
  );

  if (!claimed) return null; // already reversed by an earlier call

  const payoutToClaw = Math.max(0, reversedPayout);
  const { recovered, shortfall } = await debitEntityWallet(record.entityId, payoutToClaw, session);

  const originalPurchase = await WalletTransaction.findOne({
    platformRevenueTransactionId: record._id,
    type: 'purchase',
  }).session(session);

  const [mirror] = await WalletTransaction.create(
    [
      {
        entityId: record.entityId,
        amount: payoutToClaw,
        type: 'reversal',
        status: shortfall > 0 ? 'pending' : 'completed',
        shortfallAmount: shortfall,
        refundId: refundId || undefined,
        platformRevenueTransactionId: record._id,
        commissionRuleId: record.commissionRuleId,
        reversalOfTransactionId: originalPurchase?._id || null,
        failureReason:
          shortfall > 0
            ? `Partial clawback: ₹${(shortfall / 100).toFixed(2)} unrecoverable (entity balance already drawn down)`
            : undefined,
      },
    ],
    { session },
  );

  await PlatformRevenueTransaction.updateOne(
    { _id: record._id },
    {
      $set: {
        reversalRecovered: recovered,
        reversalShortfall: shortfall,
        reversalWalletTransactionId: mirror._id,
      },
    },
    { session },
  );

  // Only void the original credit outright when the whole thing came back.
  if (pct >= 100 && originalPurchase) {
    await WalletTransaction.updateOne(
      { _id: originalPurchase._id, status: 'completed' },
      { $set: { status: 'reversed' } },
      { session },
    );
  }

  return {
    platformRevenueTransactionId: record._id,
    isSubsidyPayment: record.isSubsidyPayment,
    reversedCommission: Math.max(0, reversedCommission),
    reversedPayout: payoutToClaw,
    recovered,
    shortfall,
    walletTransactionId: mirror._id,
  };
};

/**
 * Reverses a previously captured commission + entity payout after a refund.
 *
 * Without this, a refunded booking left the venue holding its payout and the platform its
 * commission, so every refund was funded entirely by the platform.
 *
 * Only call this once the customer has actually been made whole — clawing back while a
 * refund is still `failed` or `pending` just moves the loss around.
 *
 * Never throws for business conditions; returns a result object. Both call sites treat a
 * thrown DB error as non-fatal and log it.
 *
 * @param {object} params
 * @param {'Booking'|'FoodOrder'|'QRPayment'} params.sourceType
 * @param {string|ObjectId} params.sourceId
 * @param {number} params.reversalPercentage - 0-100; the booking's refund tier, or 100 for food orders
 * @param {'booking_cancelled'|'food_order_rejected'|'admin_manual'} params.reason
 * @param {string|null} [params.refundId] - Razorpay refund id, recorded on the mirror row
 * @param {boolean} [params.reverseSubsidyFully=true] - subsidy rows reverse 100% because
 *   cancellation returns the subscription hours to the user's quota in full
 * @param {ClientSession|null} [params.session] - caller's session; one is opened if omitted
 */
const reverseCommissionAndDebitEntity = async ({
  sourceType,
  sourceId,
  reversalPercentage,
  reason,
  refundId = null,
  reverseSubsidyFully = true,
  session = null,
}) => {
  const pct = Math.min(100, Math.max(0, Math.round(reversalPercentage || 0)));

  const result = {
    reversed: false,
    alreadyReversed: false,
    skipped: null,
    results: [],
    totalRecovered: 0,
    totalShortfall: 0,
  };

  // find() rather than findOne(): a booking that is partly subscription-covered and partly
  // paid in cash writes two rows (a subsidy row and a cash row).
  const records = await PlatformRevenueTransaction.find({ sourceType, sourceId }).session(session);

  if (records.length === 0) {
    result.skipped = 'no_revenue_record';
    return result;
  }

  const hasSubsidy = reverseSubsidyFully && records.some((r) => r.isSubsidyPayment);
  if (pct <= 0 && !hasSubsidy) {
    // No refund was owed, so the venue keeps what it earned.
    result.skipped = 'zero_refund_percentage';
    return result;
  }

  const run = async (activeSession) => {
    for (const record of records) {
      const rowPct = record.isSubsidyPayment && reverseSubsidyFully ? 100 : pct;
      if (rowPct <= 0) continue;

      const reversed = await reverseOneRecord({
        record,
        pct: rowPct,
        reason,
        refundId,
        session: activeSession,
      });

      if (reversed) result.results.push(reversed);
    }
  };

  if (session) {
    await run(session);
  } else {
    const ownSession = await mongoose.startSession();
    try {
      await ownSession.withTransaction(() => run(ownSession));
    } finally {
      await ownSession.endSession();
    }
  }

  result.reversed = result.results.length > 0;
  result.alreadyReversed = !result.reversed;
  result.totalRecovered = result.results.reduce((sum, r) => sum + r.recovered, 0);
  result.totalShortfall = result.results.reduce((sum, r) => sum + r.shortfall, 0);

  if (result.totalShortfall > 0) {
    logger.warn(
      `[COMMISSION-REVERSAL] ${sourceType} ${sourceId}: recovered ₹${(result.totalRecovered / 100).toFixed(2)}, shortfall ₹${(result.totalShortfall / 100).toFixed(2)}`,
    );
  } else if (result.reversed) {
    logger.info(
      `[COMMISSION-REVERSAL] ${sourceType} ${sourceId}: reversed at ${pct}%, recovered ₹${(result.totalRecovered / 100).toFixed(2)}`,
    );
  }

  return result;
};

module.exports = { reverseCommissionAndDebitEntity };
