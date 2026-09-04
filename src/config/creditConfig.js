/**
 * SINGLE SOURCE OF TRUTH for credit ↔ money conversion.
 *
 * Rate: 1 credit = ₹0.50  (50 paise)
 *        2 credits = ₹1
 *
 * Rewards: up to 20% of eligible cash spend → converted to credits at 1 credit = ₹0.50.
 * Each transaction earns a random cashback rate between 1% and 20% (not a fixed 20%).
 *
 * All payment / redeem / refund / reward math on the backend MUST import from here.
 */

const CREDIT_VALUE_INR = 0.5;
const CREDIT_VALUE_PAISE = 50; // 1 credit in paise
const CREDITS_PER_INR = 2; // 2 credits = ₹1
const CREDIT_EXPIRY_DAYS = 7;

/** Variable cashback band — marketing displays up to 20%, actual awarded rate per transaction is random 1%–15%. */
const SPEND_CASHBACK_PERCENT_MIN = 1;
const SPEND_CASHBACK_PERCENT_MAX = 20; // Marketing / UI display ceiling
const SPEND_CASHBACK_ACTUAL_MAX = 15;  // Actual maximum cashback percentage given to user (15% cap)

/** @deprecated Alias for SPEND_CASHBACK_PERCENT_MAX — kept for legacy imports / UI copy. */
const SPEND_CASHBACK_PERCENT = SPEND_CASHBACK_PERCENT_MAX;
const SPEND_CASHBACK_RATE = SPEND_CASHBACK_PERCENT_MAX / 100;

/** Random integer cashback percent for a single earn event (1–15 inclusive). */
const getRandomSpendCashbackPercent = () =>
  Math.floor(
    Math.random() * (SPEND_CASHBACK_ACTUAL_MAX - SPEND_CASHBACK_PERCENT_MIN + 1),
  ) + SPEND_CASHBACK_PERCENT_MIN;

/** @deprecated Use SPEND_CASHBACK_PERCENT — kept for legacy imports only. */
const CREDITS_FOR_3_HOUR_BOOKING = 50;
/** @deprecated Duration no longer gates rewards. */
const MIN_HOURS_TO_EARN_CREDITS = 3;

/** Convert credit points → rupees. */
const creditsToInr = (credits) => {
  const n = Number(credits) || 0;
  return Math.round(n * CREDIT_VALUE_INR * 100) / 100;
};

/** Convert credit points → paise (integer). */
const creditsToPaise = (credits) => {
  const n = Number(credits) || 0;
  return Math.round(n * CREDIT_VALUE_PAISE);
};

/** Convert rupees → credit points (floored). */
const inrToCredits = (inr) => {
  const n = Number(inr) || 0;
  if (n <= 0) return 0;
  return Math.floor(n / CREDIT_VALUE_INR);
};

/** Convert paise → credit points (floored). */
const paiseToCredits = (paise) => {
  const n = Number(paise) || 0;
  if (n <= 0) return 0;
  return Math.floor(n / CREDIT_VALUE_PAISE);
};

/** Max credit points redeemable against an INR payable amount. */
const maxCreditsRedeemableForAmount = (amountInr) => {
  const amount = Number(amountInr) || 0;
  if (amount <= 0) return 0;
  return Math.ceil(amount / CREDIT_VALUE_INR);
};

/**
 * INR discount from redeeming credits, capped at the payable amount.
 */
const calculateRedeemValueInr = (credits, maxAmountInr) => {
  const creditCount = Number(credits) || 0;
  const maxAmount = Number(maxAmountInr) || 0;
  if (creditCount <= 0 || maxAmount <= 0) return 0;
  return Math.min(creditsToInr(creditCount), maxAmount);
};

/** Credits to deduct for a requested redemption against a payable INR amount. */
const calculateCreditsToRedeem = (requestedCredits, maxAmountInr) => {
  const requested = Number(requestedCredits) || 0;
  if (requested <= 0) return 0;
  return Math.min(requested, maxCreditsRedeemableForAmount(maxAmountInr));
};

/**
 * INR cashback from eligible cash spend (before credit conversion).
 * @param {number} eligibleSpendInr - Real money paid (after credits/promo discounts)
 * @param {number} [cashbackPercent] - Cashback rate to apply. Capped at actual max (15%).
 */
const calculateSpendCashbackInr = (eligibleSpendInr, cashbackPercent) => {
  const spend = Number(eligibleSpendInr) || 0;
  if (spend <= 0) return 0;
  const targetPercent =
    cashbackPercent != null ? Number(cashbackPercent) : getRandomSpendCashbackPercent();
  const rate = Math.min(
    SPEND_CASHBACK_ACTUAL_MAX,
    Math.max(SPEND_CASHBACK_PERCENT_MIN, targetPercent),
  ) / 100;
  return Math.round(spend * rate * 100) / 100;
};

/**
 * Credits earned from eligible cash spend at the given cashback percent.
 * Only real money counts — not credits redeemed, promo-free, or failed payments.
 * @param {number} eligibleSpendInr
 * @param {number} [cashbackPercent] - When omitted, rolls a random 1–15% rate for this earn event.
 */
const calculateSpendCreditsEarned = (eligibleSpendInr, cashbackPercent) => {
  const percent =
    cashbackPercent != null ? cashbackPercent : getRandomSpendCashbackPercent();
  const cashbackInr = calculateSpendCashbackInr(eligibleSpendInr, percent);
  return inrToCredits(cashbackInr);
};

/** Upper-bound preview — max achievable cashback rate for user is 15%. */
const calculateMaxSpendCreditsEarned = (eligibleSpendInr) =>
  calculateSpendCreditsEarned(eligibleSpendInr, SPEND_CASHBACK_ACTUAL_MAX);

const calculateMaxSpendCashbackInr = (eligibleSpendInr) =>
  calculateSpendCashbackInr(eligibleSpendInr, SPEND_CASHBACK_ACTUAL_MAX);

/** @deprecated Alias — use calculateSpendCreditsEarned. Duration is ignored. */
const calculateBookingCreditsEarned = (realMoneyPaid, _durationHours) => {
  return calculateSpendCreditsEarned(realMoneyPaid);
};

/** Human-readable rate for copy / API responses. */
const getCreditRateLabel = () => `1 credit = ₹${CREDIT_VALUE_INR.toFixed(2)}`;

const getSpendCashbackLabel = () =>
  `Up to ${SPEND_CASHBACK_PERCENT_MAX}% cashback as credits (${SPEND_CASHBACK_PERCENT_MIN}–${SPEND_CASHBACK_PERCENT_MAX}% per transaction, ${getCreditRateLabel()})`;

module.exports = {
  CREDIT_VALUE_INR,
  CREDIT_VALUE_PAISE,
  CREDITS_PER_INR,
  CREDIT_EXPIRY_DAYS,
  SPEND_CASHBACK_PERCENT,
  SPEND_CASHBACK_PERCENT_MIN,
  SPEND_CASHBACK_PERCENT_MAX,
  SPEND_CASHBACK_RATE,
  CREDITS_FOR_3_HOUR_BOOKING,
  MIN_HOURS_TO_EARN_CREDITS,
  getRandomSpendCashbackPercent,
  creditsToInr,
  creditsToPaise,
  inrToCredits,
  paiseToCredits,
  maxCreditsRedeemableForAmount,
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
  calculateSpendCashbackInr,
  calculateSpendCreditsEarned,
  calculateMaxSpendCreditsEarned,
  calculateMaxSpendCashbackInr,
  calculateBookingCreditsEarned,
  getCreditRateLabel,
  getSpendCashbackLabel,
};
