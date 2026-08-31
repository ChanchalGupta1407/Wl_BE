const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  CREDIT_VALUE_INR,
  CREDIT_VALUE_PAISE,
  CREDITS_PER_INR,
  CREDIT_EXPIRY_DAYS,
  SPEND_CASHBACK_PERCENT,
  SPEND_CASHBACK_PERCENT_MIN,
  SPEND_CASHBACK_PERCENT_MAX,
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
  calculateMaxSpendCreditsEarned,
  calculateMaxSpendCashbackInr,
  getCreditRateLabel,
  getSpendCashbackLabel,
} = require('../config/creditConfig');

/** Public credit rules — single source of truth for FE display. */
const buildPublicCreditConfig = () => ({
  creditValueInINR: CREDIT_VALUE_INR,
  creditValuePaise: CREDIT_VALUE_PAISE,
  creditsPerInr: CREDITS_PER_INR,
  creditExpiryDays: CREDIT_EXPIRY_DAYS,
  spendCashbackPercent: SPEND_CASHBACK_PERCENT_MAX,
  spendCashbackPercentMin: SPEND_CASHBACK_PERCENT_MIN,
  spendCashbackPercentMax: SPEND_CASHBACK_PERCENT_MAX,
  spendCashbackIsVariable: true,
  creditRateLabel: getCreditRateLabel(),
  spendCashbackLabel: getSpendCashbackLabel(),
});

/**
 * GET /api/creditpoint/config
 * Returns credit conversion + cashback rules for UI copy (no calculations on FE).
 */
exports.getPublicCreditConfig = asyncErrorHandler(async (_req, res) => {
  success(res, 200, 'Credit config fetched successfully', buildPublicCreditConfig());
});

/**
 * POST /api/creditpoint/preview-redeem
 * Authoritative preview for credit redemption + earn on remaining cash.
 *
 * Body: { payableAmountInr, creditsRequested?, availableCredits? }
 */
exports.previewCreditRedemption = asyncErrorHandler(async (req, res) => {
  const { payableAmountInr, creditsRequested = 0, availableCredits } = req.body;

  const base = Math.max(0, Number(payableAmountInr) || 0);
  let requested = Math.max(0, Number(creditsRequested) || 0);

  if (availableCredits != null) {
    requested = Math.min(requested, Math.max(0, Number(availableCredits) || 0));
  }

  const { maxCreditsRedeemableForAmount } = require('../config/creditConfig');
  const maxCreditsRedeemable = maxCreditsRedeemableForAmount(base);
  const creditsToRedeem = calculateCreditsToRedeem(requested, base);
  const redeemPointsValueInINR = calculateRedeemValueInr(creditsToRedeem, base);
  const payableAmount = Math.max(0, Math.round((base - redeemPointsValueInINR) * 100) / 100);
  const pointsEarned = calculateMaxSpendCreditsEarned(payableAmount);
  const cashbackInr = calculateMaxSpendCashbackInr(payableAmount);

  success(res, 200, 'Credit redemption preview calculated', {
    payableAmountBeforeCredits: base,
    payableAmount,
    creditsToRedeem,
    redeemPointsValueInINR,
    maxCreditsRedeemable,
    pointsEarned,
    cashbackInr,
    creditConfig: buildPublicCreditConfig(),
  });
});

module.exports.buildPublicCreditConfig = buildPublicCreditConfig;
