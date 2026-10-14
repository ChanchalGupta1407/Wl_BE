/**
 * Day Pass plan templates — feature text and backend rules stay in sync.
 *
 * Feature → config mapping:
 *   Economical
 *     Additional credits worth INR 150          → includedCredits: 150
 *     Booking upto 6hrs / Max 1 Person            → maxHours: 6, maxCoveredGuests: 1
 *     Can see available hours                     → canSeeAvailableHours
 *     Restaurants/Cafes (standard venues)         → no premium/vip venue flags
 *     Food ordering is compulsory                 → waiveMandatoryFood: false
 *   Premium (inherits all Economical runtime rules via tier 2)
 *     Credits for F&B                             → canUseCreditsForFnB
 *     Networking                                  → canAccessNetworking
 *     Menu access                                 → canAccessMenu
 *     Food ordering is compulsory                 → waiveMandatoryFood: false
 *   VIP (inherits all Premium + Economical via tier 3)
 *     Exclusive premium space-types               → canAccessPremiumVenues + canAccessVipVenues
 *     Events & networking opportunities           → canAccessEvents
 *     Food ordering not mandatory                 → waiveMandatoryFood: true
 *     Personalized menu recommendations           → personalizedMenuRecommendations
 */

const mergeConfig = (base, overrides) => ({ ...base, ...overrides });

const ECONOMICAL_DAY_PASS = {
  name: 'Economical - Day Pass',
  period: 'day',
  billingType: 'one_time',
  userType: 'individual',
  tier: 1,
  description: 'Budget-friendly day pass with signup credits and standard venue access.',
  features: [
    'Additional credits worth INR 150',
    'Access amenities like Wi-Fi, charging slots and many more',
    "Access space-types like Restaurants, Cafe's",
    'Booking upto 6hrs at any single venue',
    'Max 1 Person per Booking',
    'Plan valid for 24 hours',
    'Can see available hours',
    'Food ordering is compulsory',
  ],
  config: {
    includedCredits: 150,
    maxHours: 6,
    maxCoveredGuests: 1,
    canAccessPremiumVenues: false,
    canAccessVipVenues: false,
    waiveMandatoryFood: false,
    canAccessNetworking: false,
    canUseCreditsForFnB: false,
    canAccessMenu: false,
    canAccessEvents: false,
    canSeeAvailableHours: true,
    personalizedMenuRecommendations: false,
    isMultiCity: false,
  },
};

const PREMIUM_DAY_PASS = {
  name: 'Premium - Day Pass',
  period: 'day',
  billingType: 'one_time',
  userType: 'individual',
  tier: 2,
  description: 'Premium day pass — all Economical benefits plus F&B credits, networking, and menu.',
  features: [
    'All Economical Pass features included',
    'Credits utilization for F&B at multiple venues',
    'Networking feature enabled',
    'Available menu access',
    'Food ordering is compulsory',
  ],
  config: mergeConfig(ECONOMICAL_DAY_PASS.config, {
    includedCredits: 250,
    canAccessNetworking: true,
    canUseCreditsForFnB: true,
    canAccessMenu: true,
    canAccessPremiumVenues: true,
  }),

};

const VIP_DAY_PASS = {
  name: 'VIP - Day Pass',
  period: 'day',
  billingType: 'one_time',
  userType: 'individual',
  tier: 3,
  description: 'VIP day pass — all Premium benefits plus exclusive venues, events, and waived mandatory food.',
  features: [
    'All Premium feature access',
    'Access to WorkLeisure events & Networking opportunities',
    'Exclusive premium space-types',
    'Food ordering is not mandatory',
    'Personalized menu recommendations',
  ],
  config: mergeConfig(PREMIUM_DAY_PASS.config, {
    includedCredits: 400,
    canAccessPremiumVenues: true,
    canAccessVipVenues: true,
    canAccessEvents: true,
    waiveMandatoryFood: true,
    personalizedMenuRecommendations: true,
  }),






};

const DAY_PASS_PLAN_TEMPLATES = {
  economical: ECONOMICAL_DAY_PASS,
  premium: PREMIUM_DAY_PASS,
  vip: VIP_DAY_PASS,
};

const DAY_PASS_TEMPLATE_ORDER = ['economical', 'premium', 'vip'];

const getDayPassTemplate = (key) => DAY_PASS_PLAN_TEMPLATES[key] || null;

const listDayPassTemplates = () =>
  DAY_PASS_TEMPLATE_ORDER.map((id) => {
    const template = DAY_PASS_PLAN_TEMPLATES[id];
    return {
      id,
      name: template.name,
      tier: template.tier,
      description: template.description,
      period: template.period,
      billingType: template.billingType,
      userType: template.userType,
      features: template.features,
      config: template.config,
    };
  });

module.exports = {
  ECONOMICAL_DAY_PASS,
  PREMIUM_DAY_PASS,
  VIP_DAY_PASS,
  DAY_PASS_PLAN_TEMPLATES,
  DAY_PASS_TEMPLATE_ORDER,
  getDayPassTemplate,
  listDayPassTemplates,
  mergeConfig,
};