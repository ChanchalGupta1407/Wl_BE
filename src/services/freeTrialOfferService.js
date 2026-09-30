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

/**
 * Admin-configured trial offer shown on subscription / profile after apply.
 */
const buildTrialOfferView = (plan, pricingOptionId) => {
  if (!plan) return null;

  const option = getPricingOption(plan, pricingOptionId);
  const isFreeOption = option && Number(option.price) === 0;
  const isTrialOption = Boolean(option?.isFreeTrial || isFreeOption);

  if (!isTrialOption) {
    if (plan.hasFreeTrial) {
      return {
        name: plan.name ? `Free Trial – ${plan.name}` : 'Free Trial',
        description: plan.description || '',
        durationDays: parseDurationDays(plan.period) || null,
        includedHours: plan.config?.maxHours ?? null,
        offerStartDate: null,
        offerEndDate: plan.freeTrialUntil || null,
        eligibilityCriteria: null,
        isOfferActive: plan.isActive !== false,
        features: plan.features || [],
        source: 'plan',
      };
    }
    return null;
  }

  const offer = option.trialOffer || {};
  const durationDays =
    offer.durationDays != null && offer.durationDays !== ''
      ? Number(offer.durationDays)
      : parseDurationDays(option.duration) || parseDurationDays(option.label);

  return {
    name: offer.name || option.label || plan.name || 'Free Trial',
    description: offer.description || plan.description || '',
    durationDays: Number.isFinite(durationDays) ? durationDays : null,
    includedHours:
      offer.includedHours != null && offer.includedHours !== ''
        ? Number(offer.includedHours)
        : plan.config?.maxHours ?? null,
    offerStartDate: offer.offerStartDate || null,
    offerEndDate: offer.offerEndDate || option.expiryDate || plan.freeTrialUntil || null,
    eligibilityCriteria: offer.eligibilityCriteria || null,
    isOfferActive: offer.isActive !== false && plan.isActive !== false,
    features: (option.features && option.features.length > 0 ? option.features : plan.features) || [],
    source: 'pricing_option',
  };
};

const subscriptionLooksLikeTrial = (subscription, plan, pricingOptionId) => {
  if (!subscription) return false;
  if (subscription.trialEndDate) return true;
  if (subscription.paymentGatewaySubscriptionId === 'FREE_TRIAL') return true;

  const option = getPricingOption(plan, pricingOptionId || subscription.pricingOptionId);
  if (option?.isFreeTrial || Number(option?.price) === 0) return true;

  return Boolean(
    plan?.hasFreeTrial &&
      (Number(subscription.lastPayment?.amount) === 0 ||
        subscription.paymentGatewaySubscriptionId === 'FREE_PLAN'),
  );
};

const resolveTrialEndDate = (startDate, plan, pricingOptionId) => {
  const option = getPricingOption(plan, pricingOptionId);
  const offer = option?.trialOffer;

  if (offer?.durationDays != null && offer.durationDays !== '') {
    const end = new Date(startDate);
    end.setDate(end.getDate() + Number(offer.durationDays));
    return end;
  }

  if (option?.expiryDate) return new Date(option.expiryDate);
  if (offer?.offerEndDate) return new Date(offer.offerEndDate);
  if (plan?.freeTrialUntil) return new Date(plan.freeTrialUntil);

  const days = parseDurationDays(option?.duration);
  if (days) {
    const end = new Date(startDate);
    end.setDate(end.getDate() + days);
    return end;
  }

  return null;
};

module.exports = {
  buildTrialOfferView,
  subscriptionLooksLikeTrial,
  resolveTrialEndDate,
  getPricingOption,
  parseDurationDays,
};
