const test = require('node:test');
const assert = require('node:assert');
const { calculateStandardPrice, calculatePointsEarned } = require('../src/services/pricingService');
const {
  CREDIT_VALUE_INR,
  CREDITS_PER_INR,
  SPEND_CASHBACK_PERCENT,
  creditsToInr,
  inrToCredits,
  creditsToPaise,
  calculateRedeemValueInr,
  calculateSpendCreditsEarned,
  calculateSpendCashbackInr,
} = require('../src/config/creditConfig');

test('Pricing Service tests', async (t) => {
  await t.test('calculateStandardPrice - handles durations < 3 hours', () => {
    assert.strictEqual(calculateStandardPrice(1), 149);
    assert.strictEqual(calculateStandardPrice(2), 298);
    assert.strictEqual(calculateStandardPrice(1.5), 298);
  });

  await t.test('calculateStandardPrice - handles durations >=3 and < 6 hours', () => {
    assert.strictEqual(calculateStandardPrice(3), 147);
    assert.strictEqual(calculateStandardPrice(4), 196);
    assert.strictEqual(calculateStandardPrice(5), 245);
    assert.strictEqual(calculateStandardPrice(4.2), 245);
  });

  await t.test('calculateStandardPrice - handles exactly 6 hours', () => {
    assert.strictEqual(calculateStandardPrice(6), 250);
  });

  await t.test('calculateStandardPrice - handles > 6 hours as 250 + overage', () => {
    assert.strictEqual(calculateStandardPrice(7), 299);
    assert.strictEqual(calculateStandardPrice(8), 348);
    assert.strictEqual(calculateStandardPrice(10.5), 495);
  });

  await t.test('calculateStandardPrice - handles 0 gracefully', () => {
    assert.strictEqual(calculateStandardPrice(0), 0);
  });
});

test('creditConfig conversion helpers (single source of truth)', async (t) => {
  await t.test('rate constants', () => {
    assert.strictEqual(CREDIT_VALUE_INR, 0.5);
    assert.strictEqual(CREDITS_PER_INR, 2);
    assert.strictEqual(SPEND_CASHBACK_PERCENT, 20);
  });

  await t.test('documented conversion table', () => {
    assert.strictEqual(creditsToInr(1), 0.5);
    assert.strictEqual(creditsToInr(2), 1);
    assert.strictEqual(creditsToInr(100), 50);
    assert.strictEqual(inrToCredits(1), 2);
    assert.strictEqual(creditsToPaise(1), 50);
  });

  await t.test('redeem value is capped at payable amount', () => {
    assert.strictEqual(calculateRedeemValueInr(100, 40), 40);
    assert.strictEqual(calculateRedeemValueInr(40, 40), 20);
  });
});

test('calculateSpendCreditsEarned — variable cashback rules', async (t) => {
  await t.test('20% of ₹100 spend → 40 credits (₹20 cashback)', () => {
    assert.strictEqual(calculateSpendCashbackInr(100, 20), 20);
    assert.strictEqual(calculateSpendCreditsEarned(100, 20), 40);
  });

  await t.test('20% of ₹149 spend → 59 credits', () => {
    assert.strictEqual(calculateSpendCashbackInr(149, 20), 29.8);
    assert.strictEqual(calculateSpendCreditsEarned(149, 20), 59);
  });

  await t.test('preview uses max rate via calculatePointsEarned', async () => {
    assert.strictEqual(await calculatePointsEarned('user', 149, 1), 59);
    assert.strictEqual(await calculatePointsEarned('user', 298, 2), 119);
  });

  await t.test('zero / free booking returns 0', async () => {
    assert.strictEqual(calculateSpendCreditsEarned(0, 20), 0);
    assert.strictEqual(await calculatePointsEarned('user', 0, 5), 0);
    assert.strictEqual(await calculatePointsEarned('user', null, 3), 0);
  });
});
