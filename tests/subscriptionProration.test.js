const test = require('node:test');
const assert = require('node:assert');
const {
  isPlanUpgrade,
  calculateSubscriptionProration,
} = require('../src/utils/subscriptionProration');

const economical = { tier: 1, planPrice: 150, name: 'Economical - Day Pass' };
const premium = { tier: 2, planPrice: 499, name: 'Premium - Day Pass' };
const vip = { tier: 3, planPrice: 799, name: 'VIP - Day Pass' };

test('isPlanUpgrade — tier-based day pass upgrades', () => {
  assert.strictEqual(isPlanUpgrade(economical, premium), true);
  assert.strictEqual(isPlanUpgrade(premium, vip), true);
  assert.strictEqual(isPlanUpgrade(economical, vip), true);
  assert.strictEqual(isPlanUpgrade(vip, premium), false);
  assert.strictEqual(isPlanUpgrade(vip, economical), false);
  assert.strictEqual(isPlanUpgrade(premium, economical), false);
});

test('calculateSubscriptionProration — upgrade does not apply credit anymore', () => {
  const result = calculateSubscriptionProration({
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-08-31T00:00:00.000Z'),
    oldPlan: economical,
    newPlan: premium,
    asOf: new Date('2026-08-16T00:00:00.000Z'),
  });

  assert.strictEqual(result.isUpgrade, true);
  assert.strictEqual(result.proratedCredit, 0);
  assert.strictEqual(result.effectivePrice, 499);
});

test('calculateSubscriptionProration — downgrade from VIP charges full new price', () => {
  const result = calculateSubscriptionProration({
    startDate: new Date('2026-08-14T00:00:00.000Z'),
    endDate: new Date('2026-08-15T00:00:00.000Z'),
    oldPlan: vip,
    newPlan: premium,
    asOf: new Date('2026-08-14T01:00:00.000Z'),
  });

  assert.strictEqual(result.isUpgrade, false);
  assert.strictEqual(result.proratedCredit, 0);
  assert.strictEqual(result.effectivePrice, 499);
});

test('calculateSubscriptionProration — VIP to economical is never free', () => {
  const result = calculateSubscriptionProration({
    startDate: new Date('2026-08-14T00:00:00.000Z'),
    endDate: new Date('2026-08-15T00:00:00.000Z'),
    oldPlan: vip,
    newPlan: economical,
    asOf: new Date('2026-08-14T01:00:00.000Z'),
  });

  assert.strictEqual(result.proratedCredit, 0);
  assert.strictEqual(result.effectivePrice, 150);
});

test('calculateSubscriptionProration — no credit when old plan is free', () => {
  const result = calculateSubscriptionProration({
    startDate: new Date('2026-08-01T00:00:00.000Z'),
    endDate: new Date('2026-08-31T00:00:00.000Z'),
    oldPlan: { tier: 1, planPrice: 0 },
    newPlan: premium,
  });

  assert.strictEqual(result.proratedCredit, 0);
  assert.strictEqual(result.effectivePrice, 499);
});
