/**
 * Resolves subscription plan rules from admin-configured plan.config,
 * with period-based defaults and tier inheritance:
 *   Tier 2 (Premium) includes all Tier 1 (Economical) capabilities
 *   Tier 3 (VIP) includes all Tier 2 (Premium) capabilities
 * Signup credits (includedCredits) are NEVER inherited — only tier 1 (Economical) or explicit config.
 */

const PERIOD_DEFAULTS = {
  day: { includedCredits: 150, maxHours: 6, maxCoveredGuests: 2 },
  week: { includedCredits: 450, maxHours: 30, maxCoveredGuests: 2 },
  month: { includedCredits: 1250, maxHours: 120, maxCoveredGuests: 2 },
  year: { includedCredits: 1250, maxHours: 120, maxCoveredGuests: 2 },
};

/** Economical (tier 1) baseline capabilities */
const TIER_1_CAPABILITIES = {
  canSeeAvailableHours: true,
};

/** Premium (tier 2) — all Economical rules + Premium-only capabilities */
const TIER_2_CAPABILITIES = {
  ...TIER_1_CAPABILITIES,
  canAccessNetworking: true,
  canUseCreditsForFnB: true,
  canAccessMenu: true,
};

/** VIP (tier 3) — all Premium rules + VIP-only capabilities */
const TIER_3_CAPABILITIES = {
  ...TIER_2_CAPABILITIES,
  canAccessPremiumVenues: true,
  canAccessVipVenues: true,
  canAccessEvents: true,
  waiveMandatoryFood: true,
  personalizedMenuRecommendations: true,
};

const TIER_CAPABILITY_MAP = {
  1: TIER_1_CAPABILITIES,
  2: TIER_2_CAPABILITIES,
  3: TIER_3_CAPABILITIES,
};

/** Economical day-pass booking quota inherited by Premium & VIP when not overridden. */
const ECONOMICAL_DAY_QUOTA = { maxHours: 6, maxCoveredGuests: 1 };

const PLAN_CAPABILITY_KEYS = [
  'canAccessNetworking',
  'canUseCreditsForFnB',
  'canAccessMenu',
  'canAccessEvents',
  'canSeeAvailableHours',
  'personalizedMenuRecommendations',
  'canAccessPremiumVenues',
  'canAccessVipVenues',
  'waiveMandatoryFood',
  'isMultiCity',
];

const getPeriodDefaults = (period) =>
  PERIOD_DEFAULTS[period] || {
    includedCredits: 0,
    maxHours: null,
    maxCoveredGuests: 2,
  };

const getTierCapabilities = (tier) => {
  const normalized = Math.min(3, Math.max(1, Number(tier) || 1));
  return { ...(TIER_CAPABILITY_MAP[normalized] || TIER_1_CAPABILITIES) };
};

/** Credits minted when a subscription activates — Economical-only by default; never inherited. */
const getIncludedCredits = (plan) => {
  if (!plan) return 0;
  
  // The user explicitly requested that ONLY Economical receives credits.
  // We enforce this here so it overrides any stale database config for Premium/VIP.
  const tier = Number(plan.tier) || 1;
  if (tier > 1) return 0;

  const config = plan.config || {};
  if (typeof config.includedCredits === 'number') {
    return Math.max(0, config.includedCredits);
  }
  
  return getPeriodDefaults(plan.period).includedCredits ?? 0;
};

/**
 * Hour quota — tier 2+ inherits Economical day-pass defaults (6h, 1 guest) when not explicitly set.
 */
const getPlanQuota = (plan) => {
  if (!plan) return null;

  const config = plan.config || {};
  const tier = plan.tier || 1;
  const defaults = getPeriodDefaults(plan.period);

  let maxHours =
    typeof config.maxHours === 'number' ? config.maxHours : defaults.maxHours;
  let maxCoveredGuests =
    typeof config.maxCoveredGuests === 'number'
      ? Math.max(0, config.maxCoveredGuests)
      : defaults.maxCoveredGuests ?? 2;

  if (tier >= 2 && typeof config.maxHours !== 'number') {
    maxHours = ECONOMICAL_DAY_QUOTA.maxHours;
  }
  if (tier >= 2 && typeof config.maxCoveredGuests !== 'number') {
    maxCoveredGuests = ECONOMICAL_DAY_QUOTA.maxCoveredGuests;
  }

  if (maxHours == null || maxHours <= 0) return null;

  return { maxHours, maxCoveredGuests };
};

/** Effective capabilities = tier inheritance merged with explicit plan.config overrides. */
const getPlanCapabilities = (plan) => {
  if (!plan) return {};
  const tier = plan.tier || 1;
  const inherited = getTierCapabilities(tier);
  const config = plan.config || {};

  return PLAN_CAPABILITY_KEYS.reduce((acc, key) => {
    if (typeof config[key] === 'boolean') {
      acc[key] = config[key];
    } else {
      acc[key] = inherited[key] === true;
    }
    return acc;
  }, {});
};

/** Whether a plan grants a specific capability (tier inheritance + config override). */
const hasPlanCapability = (plan, capabilityKey) => {
  if (!plan) return false;
  return getPlanCapabilities(plan)[capabilityKey] === true;
};

/** Backward-compatible helper — accepts a plan document or a legacy period string. */
const getQuotaForPlan = (planOrPeriod) => {
  if (!planOrPeriod) return null;
  if (typeof planOrPeriod === 'string') {
    return getPlanQuota({ period: planOrPeriod, config: {} });
  }
  return getPlanQuota(planOrPeriod);
};

module.exports = {
  PERIOD_DEFAULTS,
  PLAN_CAPABILITY_KEYS,
  TIER_1_CAPABILITIES,
  TIER_2_CAPABILITIES,
  TIER_3_CAPABILITIES,
  getIncludedCredits,
  getPlanQuota,
  getQuotaForPlan,
  hasPlanCapability,
  getPlanCapabilities,
  getTierCapabilities,
};
