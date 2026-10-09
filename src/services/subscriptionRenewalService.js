const pricingService = require('./pricingService');
const { calculateEndDate } = require('./subscriptionDateUtils');
const {
  resolveTrialEndDate,
  isPricingOptionFreeTrial,
} = require('./freeTrialOfferService');

const mapRazorpayPaymentEntity = (paymentEntity) => {
  if (!paymentEntity) return null;
  return {
    paymentId: paymentEntity.id,
    orderId: paymentEntity.order_id,
    subscriptionId: paymentEntity.subscription_id,
    amount: paymentEntity.amount / 100,
    currency: paymentEntity.currency,
    method: paymentEntity.method,
    bank: paymentEntity.bank,
    vpa: paymentEntity.vpa,
    card_id: paymentEntity.card_id,
    created_at: new Date(paymentEntity.created_at * 1000),
  };
};

const findPricingOptionOnPlan = (plan, pricingOptionId) => {
  if (!plan?.pricingOptions?.length || !pricingOptionId) return null;
  if (typeof plan.pricingOptions.id === 'function') {
    return plan.pricingOptions.id(pricingOptionId);
  }
  return plan.pricingOptions.find((opt) => String(opt._id) === String(pricingOptionId)) || null;
};

/**
 * First activation end date: recurring plans use plan.period cycle; trials use trial rules;
 * one-time entity rows may use pricing-option duration.
 */
const resolveActivationEndDate = ({
  subscription,
  plan,
  activationStart = new Date(),
}) => {
  const pricingOption = findPricingOptionOnPlan(plan, subscription?.pricingOptionId);

  if (pricingOption && isPricingOptionFreeTrial(pricingOption)) {
    return (
      resolveTrialEndDate(activationStart, plan, pricingOption._id) ||
      calculateEndDate(activationStart, plan.period || 'month')
    );
  }

  const billingType = subscription?.billingType || plan?.billingType;
  if (billingType === 'recurring') {
    return calculateEndDate(activationStart, plan.period || 'month');
  }

  if (plan._customExpiryDate) {
    return new Date(plan._customExpiryDate);
  }

  if (pricingOption?.duration) {
    const months = parseInt(String(pricingOption.duration), 10);
    if (!Number.isNaN(months) && String(pricingOption.duration).match(/^\d+$/)) {
      return calculateEndDate(activationStart, `${months} months`);
    }
    const dur = String(pricingOption.duration).toLowerCase();
    if (dur.includes('month') || dur.includes('year') || dur.includes('week') || dur.includes('day')) {
      return calculateEndDate(activationStart, pricingOption.duration);
    }
  }

  return calculateEndDate(activationStart, plan.period || 'month');
};

/** Extend billing cycle after Razorpay auto-debit (subscription.charged). */
const extendRecurringBillingCycle = (subscription, plan, { fromDate } = {}) => {
  const period = plan?.period || 'month';
  const base =
    fromDate instanceof Date
      ? fromDate
      : subscription.endDate && subscription.endDate > new Date()
        ? new Date(subscription.endDate)
        : new Date();

  const newEndDate = calculateEndDate(base, period);
  subscription.endDate = newEndDate;
  subscription.nextBillingDate = newEndDate;
  if (!subscription.startDate) {
    subscription.startDate = new Date();
  }
  return newEndDate;
};

const appendPaymentToSubscription = (subscription, paymentDetails) => {
  if (!paymentDetails?.paymentId) return false;

  subscription.paymentHistory = subscription.paymentHistory || [];
  if (subscription.paymentHistory.some((p) => p.paymentId === paymentDetails.paymentId)) {
    return false;
  }
  subscription.paymentHistory.push({
    paymentId: paymentDetails.paymentId,
    amount: paymentDetails.amount,
    currency: paymentDetails.currency,
    method: paymentDetails.method,
    status: 'captured',
    date: paymentDetails.created_at || new Date(),
  });

  subscription.lastPayment = {
    paymentId: paymentDetails.paymentId,
    amount: paymentDetails.amount,
    date: paymentDetails.created_at || new Date(),
  };

  subscription.paymentDetails = {
    ...(subscription.paymentDetails || {}),
    ...paymentDetails,
  };

  subscription.recoveryAttempts = 0;
  return true;
};

/**
 * Razorpay subscription.charged — auto-renew / auto-debit success.
 */
const applyRecurringChargeFromWebhook = async (subscription, plan, paymentEntity) => {
  const paymentDetails = mapRazorpayPaymentEntity(paymentEntity);
  const alreadyRecorded =
    subscription.paymentHistory?.some((p) => p.paymentId === paymentDetails?.paymentId) ||
    subscription.lastPayment?.paymentId === paymentDetails?.paymentId;
  if (alreadyRecorded) {
    return { subscription, alreadyRecorded: true, isRenewal: false };
  }

  const isFirstActivation = subscription.status === 'pending_payment';

  if (isFirstActivation) {
    const activationStart = new Date();
    const endDate = resolveActivationEndDate({
      subscription,
      plan,
      activationStart,
    });
    subscription.status = 'active';
    subscription.startDate = activationStart;
    subscription.endDate = endDate;
    subscription.nextBillingDate = endDate;
    subscription.autoRenewEnabled = subscription.billingType === 'recurring';
  } else {
    extendRecurringBillingCycle(subscription, plan);
    subscription.status = 'active';
  }

  const quota = pricingService.getQuotaForPlan(plan);
  const totalHours = quota ? quota.maxHours : 0;
  if (totalHours > 0) {
    subscription.usedHours = Math.max(0, (subscription.usedHours || 0) - totalHours);
  }

  appendPaymentToSubscription(subscription, paymentDetails);
  await subscription.save();
  return { subscription, alreadyRecorded: false, isRenewal: !isFirstActivation };
};

module.exports = {
  mapRazorpayPaymentEntity,
  resolveActivationEndDate,
  extendRecurringBillingCycle,
  appendPaymentToSubscription,
  applyRecurringChargeFromWebhook,
};
