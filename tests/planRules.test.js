const test = require('node:test');
const assert = require('node:assert');
const {
  ECONOMICAL_DAY_PASS,
  PREMIUM_DAY_PASS,
  VIP_DAY_PASS,
  listDayPassTemplates,
} = require('../src/config/dayPassPlanTemplates');
const {
  getIncludedCredits,
  getPlanQuota,
  getQuotaForPlan,
  hasPlanCapability,
  getPlanCapabilities,
  getTierCapabilities,
} = require('../src/services/planRulesService');

test('day pass templates — exact feature lists from product spec', () => {
  assert.deepStrictEqual(ECONOMICAL_DAY_PASS.features, [
    'Additional credits worth INR 150',
    'Access amenities like Wi-Fi, charging slots and many more',
    "Access space-types like Restaurants, Cafe's",
    'Booking upto 6hrs at any single venue',
    'Max 1 Person per Booking',
    'Plan valid for 24 hours',
    'Can see available hours',
    'Food ordering is compulsory',
  ]);

  assert.deepStrictEqual(PREMIUM_DAY_PASS.features, [
    'All Economical Pass features included',
    'Credits utilization for F&B at multiple venues',
    'Networking feature enabled',
    'Available menu access',
    'Food ordering is compulsory',
  ]);

  assert.deepStrictEqual(VIP_DAY_PASS.features, [
    'All Premium feature access',
    'Access to WorkLeisure events & Networking opportunities',
    'Exclusive premium space-types',
    'Food ordering is not mandatory',
    'Personalized menu recommendations',
  ]);

  assert.strictEqual(listDayPassTemplates().length, 3);
});

test('getIncludedCredits — explicit plan config overrides period defaults', () => {
  assert.strictEqual(
    getIncludedCredits({ period: 'day', config: { includedCredits: 150 } }),
    150,
  );
  assert.strictEqual(
    getIncludedCredits({ period: 'day', config: { includedCredits: 0 } }),
    0,
  );
  assert.strictEqual(getIncludedCredits({ period: 'day', config: {} }), 150);
});

test('getIncludedCredits — signup credits are NOT inherited by higher tiers', () => {
  assert.strictEqual(
    getIncludedCredits({ period: 'day', tier: 2, config: { includedCredits: 0 } }),
    0,
  );
  assert.strictEqual(getIncludedCredits({ period: 'day', tier: 2, config: {} }), 0);
  assert.strictEqual(getIncludedCredits({ period: 'day', tier: 3, config: {} }), 0);
});

test('getPlanQuota — explicit plan config overrides period defaults', () => {
  assert.deepStrictEqual(getPlanQuota({ period: 'day', config: {} }), {
    maxHours: 6,
    maxCoveredGuests: 2,
  });
  assert.deepStrictEqual(
    getPlanQuota({ period: 'day', config: { maxHours: 8, maxCoveredGuests: 3 } }),
    { maxHours: 8, maxCoveredGuests: 3 },
  );
});

test('getPlanQuota — tier 2+ inherits economical day quota when not explicitly set', () => {
  assert.deepStrictEqual(getPlanQuota({ period: 'day', tier: 2, config: {} }), {
    maxHours: 6,
    maxCoveredGuests: 1,
  });
  assert.deepStrictEqual(getPlanQuota({ period: 'day', tier: 3, config: {} }), {
    maxHours: 6,
    maxCoveredGuests: 1,
  });
});

test('tier inheritance — Premium includes all Economical capabilities', () => {
  const economicalCaps = getTierCapabilities(1);
  const premiumCaps = getPlanCapabilities({
    period: 'day',
    tier: 2,
    config: { includedCredits: 0 },
  });

  assert.strictEqual(premiumCaps.canSeeAvailableHours, economicalCaps.canSeeAvailableHours);
  assert.strictEqual(premiumCaps.canAccessNetworking, true);
  assert.strictEqual(premiumCaps.canUseCreditsForFnB, true);
  assert.strictEqual(premiumCaps.canAccessMenu, true);
  assert.strictEqual(premiumCaps.canAccessPremiumVenues, false);
  assert.strictEqual(premiumCaps.canAccessVipVenues, false);
});

test('tier inheritance — VIP includes all Premium capabilities plus exclusive venues', () => {
  const premiumCaps = getPlanCapabilities({ period: 'day', tier: 2, config: {} });
  const vipCaps = getPlanCapabilities({ period: 'day', tier: 3, config: {} });

  assert.strictEqual(vipCaps.canAccessNetworking, premiumCaps.canAccessNetworking);
  assert.strictEqual(vipCaps.canAccessMenu, premiumCaps.canAccessMenu);
  assert.strictEqual(vipCaps.canUseCreditsForFnB, premiumCaps.canUseCreditsForFnB);
  assert.strictEqual(vipCaps.canSeeAvailableHours, premiumCaps.canSeeAvailableHours);
  assert.strictEqual(vipCaps.canAccessPremiumVenues, true);
  assert.strictEqual(vipCaps.canAccessVipVenues, true);
  assert.strictEqual(vipCaps.canAccessEvents, true);
  assert.strictEqual(vipCaps.waiveMandatoryFood, true);
  assert.strictEqual(vipCaps.personalizedMenuRecommendations, true);
});

test('hasPlanCapability — explicit config can disable an inherited capability', () => {
  assert.strictEqual(
    hasPlanCapability(
      { tier: 2, config: { canAccessNetworking: false } },
      'canAccessNetworking',
    ),
    false,
  );
});

test('getQuotaForPlan — accepts legacy period string', () => {
  assert.deepStrictEqual(getQuotaForPlan('week'), { maxHours: 30, maxCoveredGuests: 2 });
});
