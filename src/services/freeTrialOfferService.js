const {
  getPlanQuota,
  getPlanCapabilities,
} = require('./planRulesService');
const { stripAutoCreditsIncludedBenefits, stripMandatoryFoodOrderBenefits } = require('../utils/planFeatureUtils');

const stripFeaturesForPlan = (features, userType) => {
  let list = stripAutoCreditsIncludedBenefits(features);
  if (userType === 'entity') {
    list = stripMandatoryFoodOrderBenefits(list);
  }
  return list;
};

/** Explicit isFreeTrial wins; price === 0 only for legacy rows without the flag. */
const isPricingOptionFreeTrial = (option) => {
  if (!option) return false;
  if (option.isFreeTrial === true) return true;
  if (option.isFreeTrial === false) return false;
  return Number(option.price) === 0;
};

const getPricingOption = (plan, pricingOptionId) => {
  if (!plan?.pricingOptions?.length || !pricingOptionId) return null;
  if (typeof plan.pricingOptions.id === 'function') {
    return plan.pricingOptions.id(pricingOptionId);
  }
  return plan.pricingOptions.find((opt) => String(opt._id) === String(pricingOptionId)) || null;
};

const parseDurationDays = (duration) => {
  if (duration == null || duration === '') return null;
  const durStr = String(duration).toLowerCase().trim();
  const match = durStr.match(/(\d+)/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  if (durStr.includes('day')) return num;
  if (durStr.includes('week')) return num * 7;
  if (durStr.includes('month')) return num * 30;
  if (durStr.includes('year') || durStr.includes('yr')) return num * 365;
  return num;
};

/** Paid plan rows: derive subscription end from duration label (same as entity onboarding). */
const computePaidOptionExpiryDate = (startDate, option) => {
  const d = new Date(startDate);
  const durStr = (option?.duration || option?.label || '').toString().toLowerCase().trim();

  let num = 1;
  const match = durStr.match(/(\d+)/);
  if (match) {
    num = parseInt(match[0], 10);
  } else if (!Number.isNaN(parseFloat(durStr))) {
    num = parseFloat(durStr);
  }
  if (num <= 0) num = 1;

  if (durStr.includes('day')) d.setDate(d.getDate() + num);
  else if (durStr.includes('week')) d.setDate(d.getDate() + num * 7);
  else if (durStr.includes('year') || durStr.includes('yr')) d.setFullYear(d.getFullYear() + num);
  else d.setMonth(d.getMonth() + num);

  return d;
};

const resolveTrialDurationDays = (plan, option) => {
  if (!option) return null;
  const offer = option.trialOffer || {};
  if (offer.durationDays != null && offer.durationDays !== '' && Number.isFinite(Number(offer.durationDays))) {
    return Number(offer.durationDays);
  }
  return parseDurationDays(option.duration) || parseDurationDays(option.label) || null;
};

/** Hours for free trials come from plan rules (Max Covered Hours), not per-offer overrides. */
const resolveIncludedHoursForPlan = (plan) => {
  const quota = getPlanQuota(plan);
  if (quota?.maxHours != null && quota.maxHours > 0) return quota.maxHours;
  return null;
};

const addDays = (date, days) => {
  const end = new Date(date);
  end.setDate(end.getDate() + Number(days));
  return end;
};

/**
 * Preview expiry shown in plan picker (activation starting today).
 */
const computePricingOptionExpiryPreview = (plan, option, referenceDate = new Date()) => {
  if (!option) return null;
  if (isPricingOptionFreeTrial(option)) {
    const days = resolveTrialDurationDays(plan, option);
    if (days == null || !Number.isFinite(days)) return null;
    return addDays(referenceDate, days);
  }
  return computePaidOptionExpiryDate(referenceDate, option);
};

const enrichPricingOptionForCatalog = (plan, option) => {
  if (!option) return option;
  const enriched = { ...option };
  const isTrial = isPricingOptionFreeTrial(option);

  enriched.computedIncludedHours = isTrial ? resolveIncludedHoursForPlan(plan) : null;
  enriched.computedTrialDurationDays = isTrial ? resolveTrialDurationDays(plan, option) : null;
  enriched.computedExpiryPreview = computePricingOptionExpiryPreview(plan, option);

  delete enriched.expiryDate;

  if (enriched.trialOffer && typeof enriched.trialOffer === 'object') {
    const { name, durationDays } = enriched.trialOffer;
    enriched.trialOffer = {
      name,
      durationDays,
    };
  }

  enriched.features = stripFeaturesForPlan(enriched.features, plan.userType);

  return enriched;
};

const enrichPlanForPublicCatalog = (plan) => {
  if (!plan) return plan;
  const plain = plan.toObject ? plan.toObject() : { ...plan };
  plain.features = stripFeaturesForPlan(plain.features, plain.userType);
  plain.pricingOptions = (plain.pricingOptions || []).map((opt) =>
    enrichPricingOptionForCatalog(plain, opt),
  );
  const hasFreeTrialRow = (plain.pricingOptions || []).some((opt) => isPricingOptionFreeTrial(opt));
  plain.computedPlanIncludedHours = hasFreeTrialRow ? resolveIncludedHoursForPlan(plain) : null;
  plain.effectiveCapabilities = getPlanCapabilities(plain);
  plain.planQuota = getPlanQuota(plain);
  return plain;
};

/**
 * Admin-configured trial offer shown on subscription / profile after apply.
 */
const buildTrialOfferView = (plan, pricingOptionId) => {
  if (!plan) return null;

  const option = getPricingOption(plan, pricingOptionId);
  const isTrialOption = isPricingOptionFreeTrial(option);

  if (!isTrialOption) {
    if (plan.userType === 'entity' && option) {
      return null;
    }
    if (plan.hasFreeTrial) {
      const durationDays = parseDurationDays(plan.period) || null;
      const computedExpiryPreview =
        durationDays != null && Number.isFinite(durationDays) ? addDays(new Date(), durationDays) : null;
      return {
        name: plan.name ? `Free Trial – ${plan.name}` : 'Free Trial',
        description: plan.description || '',
        durationDays,
        includedHours: resolveIncludedHoursForPlan(plan),
        computedExpiryPreview,
        features: stripAutoCreditsIncludedBenefits(plan.features || []),
        source: 'plan',
      };
    }
    return null;
  }

  const offer = option.trialOffer || {};
  const durationDays = resolveTrialDurationDays(plan, option);
  const computedExpiryPreview =
    durationDays != null && Number.isFinite(durationDays) ? addDays(new Date(), durationDays) : null;

  return {
    name: offer.name || option.label || plan.name || 'Free Trial',
    description: (option.description || '').trim() || plan.description || '',
    durationDays: Number.isFinite(durationDays) ? durationDays : null,
    includedHours: resolveIncludedHoursForPlan(plan),
    computedExpiryPreview,
    features: stripFeaturesForPlan(
      (option.features && option.features.length > 0 ? option.features : plan.features) || [],
      plan.userType,
    ),
    source: 'pricing_option',
  };
};

const subscriptionLooksLikeTrial = (subscription, plan, pricingOptionId) => {
  if (!subscription) return false;
  if (subscription.trialEndDate) return true;
  if (subscription.paymentGatewaySubscriptionId === 'FREE_TRIAL') return true;

  const option = getPricingOption(plan, pricingOptionId || subscription.pricingOptionId);
  if (isPricingOptionFreeTrial(option)) return true;

  return Boolean(
    plan?.hasFreeTrial &&
      (Number(subscription.lastPayment?.amount) === 0 ||
        subscription.paymentGatewaySubscriptionId === 'FREE_PLAN'),
  );
};

const resolveTrialEndDate = (startDate, plan, pricingOptionId) => {
  const option = getPricingOption(plan, pricingOptionId);

  if (option) {
    if (isPricingOptionFreeTrial(option)) {
      const days = resolveTrialDurationDays(plan, option);
      if (days != null && Number.isFinite(days)) {
        return addDays(startDate, days);
      }
      return null;
    }
    return computePaidOptionExpiryDate(startDate, option);
  }

  if (plan?.hasFreeTrial) {
    const days = parseDurationDays(plan.period);
    if (days != null && Number.isFinite(days)) {
      return addDays(startDate, days);
    }
  }

  return null;
};

module.exports = {
  buildTrialOfferView,
  subscriptionLooksLikeTrial,
  resolveTrialEndDate,
  getPricingOption,
  parseDurationDays,
  isPricingOptionFreeTrial,
  resolveIncludedHoursForPlan,
  resolveTrialDurationDays,
  computePricingOptionExpiryPreview,
  enrichPlanForPublicCatalog,
  enrichPricingOptionForCatalog,
};
