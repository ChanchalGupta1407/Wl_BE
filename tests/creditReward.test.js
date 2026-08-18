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

test('getRandomSpendCashbackPercent — within 1–20 band', () => {
  for (let i = 0; i < 50; i += 1) {
    const pct = getRandomSpendCashbackPercent();
    assert.ok(pct >= 1 && pct <= 20, `expected 1–20, got ${pct}`);
  }
});

test('calculateSpendCreditsEarned — fixed percent', () => {
  assert.strictEqual(calculateSpendCashbackInr(500, 20), 100);
  assert.strictEqual(calculateSpendCreditsEarned(500, 20), 200); // ₹100 → 200 credits
  assert.strictEqual(calculateSpendCreditsEarned(500, 10), 100); // ₹50 → 100 credits
  assert.strictEqual(calculateSpendCreditsEarned(0, 20), 0);
});

test('calculateMaxSpendCreditsEarned — preview uses max rate', () => {
  assert.strictEqual(calculateMaxSpendCreditsEarned(100), 40); // 20% of ₹100
});
