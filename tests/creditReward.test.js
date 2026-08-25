const test = require('node:test');
const assert = require('node:assert');
const {
  calculateSpendCreditsEarned,
  calculateMaxSpendCreditsEarned,
  calculateSpendCashbackInr,
  getRandomSpendCashbackPercent,
  SPEND_CASHBACK_PERCENT,
  SPEND_CASHBACK_PERCENT_MIN,
  SPEND_CASHBACK_PERCENT_MAX,
} = require('../src/config/creditConfig');

test('credit reward — variable spend cashback config', () => {
  assert.strictEqual(SPEND_CASHBACK_PERCENT, 20);
  assert.strictEqual(SPEND_CASHBACK_PERCENT_MIN, 1);
  assert.strictEqual(SPEND_CASHBACK_PERCENT_MAX, 20);
});

test('getRandomSpendCashbackPercent — within 1–15 actual band', () => {
  for (let i = 0; i < 50; i += 1) {
    const pct = getRandomSpendCashbackPercent();
    assert.ok(pct >= 1 && pct <= 15, `expected 1–15, got ${pct}`);
  }
});

test('calculateSpendCreditsEarned — fixed percent capped at 15%', () => {
  assert.strictEqual(calculateSpendCashbackInr(500, 20), 75); // Capped at 15% of ₹500 = ₹75
  assert.strictEqual(calculateSpendCreditsEarned(500, 20), 150); // ₹75 → 150 credits
  assert.strictEqual(calculateSpendCreditsEarned(500, 10), 100); // 10% of ₹500 = ₹50 → 100 credits
  assert.strictEqual(calculateSpendCreditsEarned(0, 20), 0);
});

test('calculateMaxSpendCreditsEarned — preview uses max achievable 15% rate', () => {
  assert.strictEqual(calculateMaxSpendCreditsEarned(100), 30); // 15% of ₹100 = ₹15 → 30 credits
});
