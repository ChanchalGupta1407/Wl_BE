const mongoose = require('mongoose');
const Entity = require('../models/entity');
const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const { finalizeSubscription } = require('./subscriptionFinalizationService');
const { resolveTrialEndDate, isPricingOptionFreeTrial } = require('../services/freeTrialOfferService');

const getExpiryDateFromDuration = (startDate, dur) => {
  const d = new Date(startDate);
  const durStr = (dur || '').toString().toLowerCase().trim();

  let num = 1;
  const match = durStr.match(/(\d+)/);
  if (match) {
    num = parseInt(match[0], 10);
  } else if (!isNaN(parseFloat(durStr))) {
    num = parseFloat(durStr);
  }

  if (num <= 0) num = 1;

  if (durStr.includes('day')) d.setDate(d.getDate() + num);
  else if (durStr.includes('week')) d.setDate(d.getDate() + num * 7);
  else if (durStr.includes('year') || durStr.includes('yr')) d.setFullYear(d.getFullYear() + num);
  else d.setMonth(d.getMonth() + num);

  return d;
};

const resolveEndDateFromOnboarding = (onboarding) => {
  if (onboarding.subscriptionExpiryDate) {
    return new Date(onboarding.subscriptionExpiryDate);
  }
  if (onboarding.exactExpiryDate) {
    return new Date(onboarding.exactExpiryDate);
  }
  const startDate = onboarding.subscriptionStartDate || onboarding.paidAt || new Date();
  if (onboarding.duration) {
    return getExpiryDateFromDuration(startDate, onboarding.duration);
  }
  return getExpiryDateFromDuration(startDate, 'month');
};

const resolvePricingOption = (plan, onboarding) => {
  if (!plan?.pricingOptions?.length) return null;
  if (onboarding.pricingOptionId) {
    return plan.pricingOptions.id(onboarding.pricingOptionId);
  }
  if (onboarding.duration) {
    return plan.pricingOptions.find((opt) => opt.duration === onboarding.duration) || null;
  }
  return null;
};

/**
 * Creates or refreshes an ActiveSubscription from a completed entity onboarding / free trial.
 */
const syncEntitySubscriptionFromOnboarding = async (entityInput) => {
  const entity =
    entityInput?.onboardingPayment != null
      ? entityInput
      : await Entity.findById(entityInput);

  if (!entity?.onboardingPayment) return null;

  const onboarding = entity.onboardingPayment;
  if (!['completed', 'waived'].includes(onboarding.status)) {
    return null;
  }

  const planId = onboarding.planId;
  if (!planId) return null;

  const plan = await Plan.findById(planId);
  if (!plan) return null;

  if (onboarding.workleisureSubscriptionId) {
    const existing = await ActiveSubscription.findById(onboarding.workleisureSubscriptionId).populate(
      'plan',
    );
    if (existing && ['active', 'pending_cancellation'].includes(existing.status)) {
      entity.activeSubscription = existing._id;
      await entity.save();
      return existing;
    }
  }

  const startDate = onboarding.subscriptionStartDate || onboarding.paidAt || new Date();
  const pricingOption = resolvePricingOption(plan, onboarding);
  const pricingOptionId = onboarding.pricingOptionId || pricingOption?._id;

  let endDate = resolveEndDateFromOnboarding(onboarding);
  const trialEndFromOffer = resolveTrialEndDate(startDate, plan, pricingOptionId);
  if (trialEndFromOffer) {
    endDate = trialEndFromOffer;
  }
  if (!endDate) return null;

  const isTrial = Boolean(
    onboarding.isTrial || (pricingOption && isPricingOptionFreeTrial(pricingOption)),
  );

  let subscription = await ActiveSubscription.findOne({
    subscriber: entity._id,
    subscriberType: 'Entity',
    status: 'active',
    plan: planId,
    $or: [{ endDate: { $gt: new Date() } }, { endDate: null }],
  }).sort({ createdAt: -1 });

  if (
    subscription &&
    (!pricingOptionId || String(subscription.pricingOptionId) === String(pricingOptionId))
  ) {
    subscription.endDate = endDate;
    subscription.nextBillingDate = endDate;
    subscription.startDate = subscription.startDate || startDate;
    if (isTrial) subscription.trialEndDate = endDate;
    await subscription.save();
    entity.activeSubscription = subscription._id;
    await entity.save();
    return subscription.populate('plan');
  }

  await ActiveSubscription.updateMany(
    {
      subscriber: entity._id,
      subscriberType: 'Entity',
      status: { $in: ['active', 'pending_cancellation'] },
    },
    { status: 'expired' },
  );

  const resolvedBillingType =
    onboarding.billingType === 'recurring' && plan.billingType === 'recurring'
      ? 'recurring'
      : 'one_time';

  subscription = new ActiveSubscription({
    plan: planId,
    pricingOptionId: pricingOptionId || undefined,
    subscriber: entity._id,
    subscriberType: 'Entity',
    status: 'pending_payment',
    billingType: resolvedBillingType,
    autoRenewEnabled: resolvedBillingType === 'recurring',
    trialEndDate: isTrial ? endDate : undefined,
    paymentGatewaySubscriptionId:
      onboarding.razorpaySubscriptionId ||
      (Number(onboarding.amount) === 0 ? 'FREE_TRIAL' : 'ONBOARDING_PAYMENT'),
    paymentGatewayOrderId: onboarding.orderId || undefined,
    lastPayment:
      onboarding.amount != null
        ? {
            amount: onboarding.amount,
            date: onboarding.paidAt || startDate,
          }
        : undefined,
  });

  const planForFinalize = plan.toObject();
  planForFinalize._customExpiryDate = endDate;

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    await subscription.save({ session });
    await finalizeSubscription({
      subscription,
      plan: planForFinalize,
      paymentDetails:
        Number(onboarding.amount) > 0 && onboarding.paymentId
          ? {
              paymentId: onboarding.paymentId,
              amount: onboarding.amount,
              currency: 'INR',
              orderId: onboarding.orderId,
              created_at: startDate,
            }
          : null,
      session,
    });
    if (isTrial) {
      subscription.trialEndDate = endDate;
      await subscription.save({ session });
    }
    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }

  entity.activeSubscription = subscription._id;
  await entity.save();

  return ActiveSubscription.findById(subscription._id).populate('plan');
};

module.exports = {
  syncEntitySubscriptionFromOnboarding,
  resolveEndDateFromOnboarding,
  getExpiryDateFromDuration,
};
