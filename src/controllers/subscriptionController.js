const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const mongoose = require('mongoose');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const subscriptionService = require('../services/subscriptionService');
const razorpayService = require('../services/razorpayService');
const ErrorHandler = require('../utils/errorHandler');
const logger = require('../utils/logger');
const pricingService = require('../services/pricingService');
const { getPlanCapabilities, getIncludedCredits, getPlanQuota } = require('../services/planRulesService');
const {
  syncEntitySubscriptionFromOnboarding,
} = require('../services/entityOnboardingSubscriptionService');
const {
  buildTrialOfferView,
  subscriptionLooksLikeTrial,
  enrichPlanForPublicCatalog,
  resolveTrialEndDate,
  getPricingOption,
  isPricingOptionFreeTrial,
  resolveIncludedHoursForPlan,
} = require('../services/freeTrialOfferService');
const { isRazorpayAutoDebitSupported } = require('../services/subscriptionDateUtils');

const enrichSubscriptionStatus = (subscription) => {
  const plan = subscription.plan;
  const pricingOption = getPricingOption(plan, subscription.pricingOptionId);
  const isEntityPaidOption =
    plan?.userType === 'entity' &&
    pricingOption &&
    !isPricingOptionFreeTrial(pricingOption);
  let trialOffer = isEntityPaidOption ? null : buildTrialOfferView(plan, subscription.pricingOptionId);
  const isTrial = subscriptionLooksLikeTrial(subscription, plan, subscription.pricingOptionId);

  let totalHours = null;
  let remainingHours = null;

  if (isTrial) {
    const hours =
      trialOffer?.includedHours != null
        ? Number(trialOffer.includedHours)
        : resolveIncludedHoursForPlan(plan);
    if (hours != null && Number.isFinite(hours) && hours > 0) {
      totalHours = hours;
      remainingHours = totalHours - (subscription.usedHours || 0);
    }
  } else if (!isEntityPaidOption && subscription.plan && subscription.plan.period) {
    const quota = pricingService.getQuotaForPlan(subscription.plan);
    if (quota) {
      totalHours = quota.maxHours;
      remainingHours = totalHours - (subscription.usedHours || 0);
    }
  }

  const plain = subscription.toObject ? subscription.toObject() : { ...subscription };
  const billingType = plain.billingType || plan?.billingType;
  const autoDebitSupported = isRazorpayAutoDebitSupported(plan?.period, 'month');

  return {
    ...plain,
    billingType: autoDebitSupported ? billingType : 'one_time',
    autoRenewEnabled:
      autoDebitSupported &&
      (plain.autoRenewEnabled != null
        ? Boolean(plain.autoRenewEnabled)
        : billingType === 'recurring'),
    isTrial,
    trialStatus: isTrial && subscription.status === 'active' ? 'active' : subscription.status,
    trialOffer: isTrial ? trialOffer : null,
    trialEndDate: subscription.trialEndDate || (isTrial ? subscription.endDate : null),
    includedCredits: plan ? getIncludedCredits(plan) : 0,
    includedHours: isTrial ? totalHours : null,
    totalHours,
    remainingHours,
    planCapabilities: plan ? getPlanCapabilities(plan) : {},
    planQuota: plan ? getPlanQuota(plan) : null,
  };
};
const emailService = require('../helper/emailService');
const PaymentTransaction = require('../models/paymentTransaction');
const {
  finalizeSubscription,
  calculateEndDate,
} = require('../services/subscriptionFinalizationService');
const { agenda } = require('../agenda/agendaManager');

/**
 * @description Fetches all available, active subscription plans.
 * @route GET /api/v1/subscriptions/plans
 * @access Public
 */
exports.getAvailablePlans = asyncErrorHandler(async (req, res) => {
  const { userType } = req.query;
  const filter = { isActive: true };

  if (userType) {
    filter.userType = userType;
  }

  const plans = await Plan.find(filter).lean();
  success(res, 200, 'Available subscription plans fetched successfully', {
    data: plans.map(enrichPlanForPublicCatalog),
  });
});

/**
 * @description Creates a new subscription for a user, entity, or organisation.
 * This is the entry point for the subscription process and will involve payment gateway integration.
 * @route POST /api/v1/subscriptions/subscribe
 * @access Private (Authenticated User/Entity/Org)
 */
exports.createSubscription = asyncErrorHandler(async (req, res) => {
  const { planId, pricingOptionId } = req.body;
  const user = req.user;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createSubscription | User: ${user?.user_id || 'unknown'} | Details: Initiating subscription for plan ${planId}`,
  );

  try {
    const result = await subscriptionService.createSubscription(planId, user, pricingOptionId);
    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createSubscription | User: ${user?.user_id || 'unknown'} | Status: Success | Details: Subscription initiated`,
    );
    success(res, 201, 'Subscription initiated successfully. Please complete payment.', {
      data: result,
    });
  } catch (err) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createSubscription | User: ${user?.user_id || 'unknown'} | Status: Error | Details: ${err.message}`,
    );
    error(res, 400, err.message);
  }
});

/**
 * @description Cancels an active subscription.
 * @route DELETE /api/v1/subscriptions/:subscriptionId/cancel
 * @access Private (Owner of the subscription)
 */
exports.cancelSubscription = asyncErrorHandler(async (req, res) => {
  const { subscriptionId } = req.params;
  const user = req.user;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: cancelSubscription | User: ${user?.user_id || 'unknown'} | Details: Cancelling subscription ${subscriptionId}`,
  );

  try {
    const updatedSubscription = await subscriptionService.cancelSubscription(subscriptionId, user);
    success(res, 200, 'Subscription cancelled successfully', {
      data: updatedSubscription,
    });
  } catch (err) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: cancelSubscription | User: ${user?.user_id || 'unknown'} | Status: Error | Details: ${err.message}`,
    );
    error(res, 400, err.message);
  }
});

/**
 * @description Changes an active subscription.
 * @route PUT /api/v1/subscriptions/:subscriptionId/change
 * @access Private (Owner of the subscription)
 */
exports.changeSubscription = asyncErrorHandler(async (req, res) => {
  const { subscriptionId } = req.params;
  const { newPlanId, pricingOptionId } = req.body;
  const user = req.user;

  try {
    const updatedSubscription = await subscriptionService.changeSubscription(
      subscriptionId,
      newPlanId,
      user,
      pricingOptionId,
    );
    success(res, 200, 'Subscription changed successfully', {
      data: updatedSubscription,
    });
  } catch (err) {
    error(res, 400, err.message);
  }
});

/**
 * @description Retrieves the subscription status for the currently authenticated user/entity/org.
 * @route GET /api/v1/subscriptions/status
 * @access Private
 */
exports.getSubscriptionStatus = asyncErrorHandler(async (req, res) => {
  const { user_id, role, entity_id, organisation_id } = req.user;

  let subscriberId;
  let subscriberType;

  // Determine the subscriber based on the user's role
  if (role === 'professional') {
    subscriberId = user_id;
    subscriberType = 'User';
  } else if (role === 'entity_manager') {
    subscriberId = entity_id;
    subscriberType = 'Entity';
  } else if (role === 'organisation') {
    subscriberId = organisation_id;
    subscriberType = 'Organisation';
  } else {
    return error(res, 400, 'Cannot determine subscription status for your role.');
  }

  // Batch update expired subscriptions
  await ActiveSubscription.updateMany(
    {
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: 'active',
      endDate: { $lt: new Date() },
    },
    { status: 'expired' },
  );

  if (role === 'entity_manager' && entity_id) {
    const entity = await Entity.findById(entity_id);
    if (
      entity?.onboardingPayment?.status === 'completed' ||
      entity?.onboardingPayment?.status === 'waived'
    ) {
      const hasValidActive = await ActiveSubscription.findOne({
        subscriber: entity_id,
        subscriberType: 'Entity',
        status: 'active',
        $or: [{ endDate: { $gt: new Date() } }, { endDate: null }],
      });
      if (!hasValidActive) {
        try {
          await syncEntitySubscriptionFromOnboarding(entity);
        } catch (syncErr) {
          logger.error('[getSubscriptionStatus] Onboarding sync failed: %s', syncErr.message);
        }
      }
    }
  }

  // Find the most recent active and valid subscription
  let subscription = await ActiveSubscription.findOne({
    subscriber: subscriberId,
    subscriberType: subscriberType,
    status: 'active',
    $or: [{ endDate: { $gt: new Date() } }, { endDate: null }],
  })
    .populate('plan')
    .sort({ createdAt: -1 })
    .lean();

  // If no valid active subscription found, get the latest one (any status)
  if (!subscription) {
    subscription = await ActiveSubscription.findOne({
      subscriber: subscriberId,
      subscriberType: subscriberType,
    })
      .populate('plan')
      .sort({ createdAt: -1 })
      .lean();
  }

  if (!subscription && role === 'entity_manager' && entity_id) {
    const entity = await Entity.findById(entity_id).lean();
    const onboarding = entity?.onboardingPayment;
    if (
      onboarding?.status === 'completed' &&
      onboarding.planId &&
      onboarding.subscriptionExpiryDate &&
      new Date(onboarding.subscriptionExpiryDate) > new Date()
    ) {
      const plan = await Plan.findById(onboarding.planId).lean();
      const fallbackSub = {
        status: 'active',
        startDate: onboarding.subscriptionStartDate || onboarding.paidAt,
        endDate: onboarding.subscriptionExpiryDate,
        trialEndDate: onboarding.subscriptionExpiryDate,
        pricingOptionId: onboarding.pricingOptionId,
        plan,
        planName: onboarding.plan,
        usedHours: 0,
        lastPayment: { amount: onboarding.amount ?? 0 },
        paymentGatewaySubscriptionId:
          Number(onboarding.amount) === 0 || onboarding.isTrial ? 'FREE_TRIAL' : 'ONBOARDING_PAYMENT',
      };
      return success(res, 200, 'Subscription status fetched successfully', {
        data: enrichSubscriptionStatus(fallbackSub),
      });
    }

    return success(res, 200, 'No active subscription found.', { data: null });
  }

  if (!subscription) {
    return success(res, 200, 'No active subscription found.', { data: null });
  }

  success(res, 200, 'Subscription status fetched successfully', {
    data: enrichSubscriptionStatus(subscription),
  });
});

/**
 * @description Retrieves the payment history for the currently authenticated user/entity/org.
 * @route GET /api/v1/subscriptions/payments/history
 * @access Private
 */
exports.getPaymentHistory = asyncErrorHandler(async (req, res) => {
  const { user_id, role, entity_id, organisation_id } = req.user;

  let subscriberId;
  let subscriberType;

  // Determine the subscriber based on the user's role
  if (role === 'professional') {
    subscriberId = user_id;
    subscriberType = 'User';
  } else if (role === 'entity_manager') {
    subscriberId = entity_id;
    subscriberType = 'Entity';
  } else if (role === 'organisation') {
    subscriberId = organisation_id;
    subscriberType = 'Organisation';
  } else {
    return error(res, 400, 'Cannot determine payment history for your role.');
  }

  const payments = await ActiveSubscription.find({
    subscriber: subscriberId,
    subscriberType: subscriberType,
  })
    .select('paymentHistory status')
    .sort({ createdAt: -1 });

  // Format the payments to be more user-friendly
  const formattedPayments = [];

  payments.forEach((sub) => {
    if (sub.paymentHistory && sub.paymentHistory.length > 0) {
      // If payment history array exists, push all of them
      sub.paymentHistory.forEach((payment) => {
        formattedPayments.push({
          amount: payment.amount,
          currency: payment.currency,
          method: payment.method,
          createdAt: payment.date,
          status: payment.status || sub.status, // Fallback to sub status if payment status isn't available
        });
      });
    }
  });

  // Sort all payments across all subscriptions by descending date
  formattedPayments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  success(res, 200, 'Payment history fetched successfully', {
    data: formattedPayments,
  });
});

/**
 * @description Manually activates a subscription for a given subscriber.
 * This is for development/admin use only to bypass payment.
 * @route POST /api/v1/subscriptions/manual-activate
 * @access Admin
 */
exports.manuallyActivateSubscription = asyncErrorHandler(async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return error(res, 403, 'This feature is disabled in production.');
  }

  const { planId, subscriberId, subscriberType } = req.body;

  if (!['User', 'Entity', 'Organisation'].includes(subscriberType)) {
    return error(res, 400, 'Invalid subscriber type.');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const plan = await Plan.findById(planId).session(session);
    if (!plan) {
      throw new ErrorHandler('Plan not found.', 404);
    }

    const subscriberModel = mongoose.model(subscriberType);
    const subscriber = await subscriberModel.findById(subscriberId).session(session);
    if (!subscriber) {
      throw new ErrorHandler(`Subscriber of type '${subscriberType}' not found.`, 404);
    }

    // Deactivate any existing subscription for the subscriber
    await ActiveSubscription.updateMany(
      { subscriber: subscriberId, subscriberType: subscriberType },
      { status: 'cancelled' },
    ).session(session);

    const now = new Date();
    const endDate = calculateEndDate(now, plan.period);

    const newActiveSubscription = new ActiveSubscription({
      plan: planId,
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: 'pending_payment',
    });

    await finalizeSubscription({
      subscription: newActiveSubscription,
      plan,
      paymentDetails: {
        paymentId: `manual_${Date.now()}`,
        amount: plan.planPrice,
        currency: 'INR',
        method: 'manual',
        created_at: now,
      },
      isManual: true,
      session,
    });

    return success(res, 200, 'Subscription manually activated successfully', {
      data: newActiveSubscription,
    });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

/**
 * @description Verifies a subscription payment and activates the subscription.
 * @route POST /api/v1/subscriptions/verify-payment
 * @access Private
 */
exports.verifySubscriptionPayment = asyncErrorHandler(async (req, res) => {
  const {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_order_id,
    razorpay_signature,
    subscriptionId,
  } = req.body;
  const redirectUrl = process.env.FRONTEND_URL || 'https://workleisure.in'; // Define redirectUrl

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Details: Verifying payment for subscription ${subscriptionId}`,
  );

  if (!razorpay_payment_id || !razorpay_signature || !subscriptionId) {
    return error(res, 400, 'Missing required payment verification fields.');
  }

  if (razorpay_subscription_id) {
    const isValidSubSig = razorpayService.verifySubscriptionPaymentSignature(
      razorpay_payment_id,
      razorpay_subscription_id,
      razorpay_signature,
    );
    if (!isValidSubSig) {
      return error(res, 400, 'Invalid subscription payment signature.');
    }
  } else if (razorpay_order_id) {
    const isValidOrderSig = razorpayService.verifyPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    );
    if (!isValidOrderSig) {
      return error(res, 400, 'Invalid payment signature.');
    }
  }

  // 1. First, fetch payment details from Razorpay OUTSIDE the transaction.
  // This prevents slow external API calls from holding database locks or causing transaction timeouts.
  const payment = await razorpayService.fetchPayment(razorpay_payment_id);

  // 2. If payment is in 'authorized' state, attempt to capture it immediately.
  // Some payment methods (like international cards) might require explicit capture.
  if (payment.status === 'authorized') {
    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Details: Payment ${razorpay_payment_id} is authorized, attempting manual capture.`,
    );
    try {
      // razorpay.payments.capture(paymentId, amount, currency)
      // Note: amount is in paise
      await razorpayService.razorpay.payments.capture(
        razorpay_payment_id,
        payment.amount,
        payment.currency,
      );
      // Re-fetch to confirm it's now 'captured'
      const updatedPayment = await razorpayService.fetchPayment(razorpay_payment_id);
      if (updatedPayment.status === 'captured') {
        payment.status = 'captured';
        logger.info(
          `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Details: Payment ${razorpay_payment_id} successfully captured.`,
        );
      }
    } catch (captureErr) {
      logger.error(
        `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Error: Failed to capture payment ${razorpay_payment_id}: ${captureErr.message}`,
      );
    }
  }

  if (payment.status !== 'captured') {
    // If still authorized but capture failed or not possible, return 202 to the frontend
    // The cron job or webhook will eventually handle it when it moves to 'captured'
    if (payment.status === 'authorized') {
      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        const subscription = await ActiveSubscription.findById(subscriptionId).session(session);
        if (subscription) {
          subscription.status = 'pending_payment';
          await subscription.save({ session });
        }
        await session.commitTransaction();
      } catch (err) {
        await session.abortTransaction();
      } finally {
        session.endSession();
      }

      return success(
        res,
        202,
        'Payment authorized, awaiting capture. Subscription will be activated once capture is confirmed.',
        {
          payment_id: razorpay_payment_id,
          redirectUrl: `${redirectUrl}/payment_pending?reference=${razorpay_payment_id}`,
        },
      );
    } else {
      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        const subscription = await ActiveSubscription.findById(subscriptionId).session(session);
        if (subscription) {
          subscription.status = 'failed_payment';
          await subscription.save({ session });
        }
        await session.commitTransaction();
      } catch (err) {
        await session.abortTransaction();
      } finally {
        session.endSession();
      }
      return error(res, 400, `Payment not captured. Current status: ${payment.status}`);
    }
  }

  // 3. Start transaction ONLY for database updates
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const subscription = await ActiveSubscription.findById(subscriptionId).session(session);
    if (!subscription) {
      throw new ErrorHandler('Subscription not found.', 404);
    }

    if (subscription.status === 'active') {
      await session.abortTransaction();
      session.endSession();
      return success(res, 200, 'Subscription is already active!', { data: subscription });
    }

    // Calculate end date based on plan period
    let plan = await Plan.findById(subscription.plan).session(session);
    if (!plan) {
      throw new ErrorHandler('Associated plan not found.', 404);
    }

    if (subscription.pricingOptionId && plan.pricingOptions && plan.pricingOptions.length > 0) {
      const selectedOption = plan.pricingOptions.id(subscription.pricingOptionId);
      if (selectedOption) {
        plan = { ...plan.toObject() };
        const resolvedEnd = resolveTrialEndDate(new Date(), plan, selectedOption._id);
        if (resolvedEnd) {
          plan._customExpiryDate = resolvedEnd;
        } else if (selectedOption.duration) {
          const months = parseInt(selectedOption.duration, 10);
          if (!isNaN(months)) {
            plan.period = `${months} months`;
          }
        }
      }
    }

    const { mapRazorpayPaymentEntity } = require('../services/subscriptionRenewalService');
    const paymentDetails = mapRazorpayPaymentEntity(payment) || {
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
      amount: payment.amount / 100,
      currency: payment.currency,
      method: payment.method,
      created_at: new Date(payment.created_at * 1000),
    };
    paymentDetails.signature = razorpay_signature;
    paymentDetails.subscriptionId = razorpay_subscription_id || null;

    await finalizeSubscription({
      subscription,
      plan,
      paymentDetails,
      session,
    });

    if (razorpay_subscription_id) {
      subscription.paymentGatewaySubscriptionId = razorpay_subscription_id;
      subscription.autoRenewEnabled = subscription.billingType === 'recurring';
      try {
        const rzpSub = await razorpayService.fetchSubscription(razorpay_subscription_id);
        subscription.razorpaySubscriptionStatus = rzpSub.status;
      } catch (fetchErr) {
        logger.warn(
          `[verifySubscriptionPayment] Could not fetch Razorpay subscription ${razorpay_subscription_id}: ${fetchErr.message}`,
        );
      }
    }
    await subscription.save({ session });

    await session.commitTransaction();
    session.endSession();

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Status: Success | Details: Subscription ${subscriptionId} activated`,
    );

    if (agenda) {
      await agenda.cancel({
        name: 'subscription_recovery',
        'data.subscriptionId': subscription._id,
      });
      logger.info(
        `[Agenda] Cancelled pending subscription_recovery job for subscription ${subscription._id}`,
      );
    }

    return success(res, 200, 'Subscription activated successfully!', { data: subscription });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

exports.getAllActiveSubscriptions = asyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const { status, subscriberType, planId, sortBy, sortOrder } = req.query;
  const filter = {};

  if (status) {
    filter.status = status;
  }

  if (subscriberType) {
    filter.subscriberType = subscriberType;
  }

  if (planId) {
    filter.plan = planId;
  }
  const sort = {};
  if (sortBy) {
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;
  } else {
    sort.createdAt = -1;
  }

  const subscriptions = await ActiveSubscription.find(filter)
    .populate('plan')
    .populate({
      path: 'subscriber',
      select: 'name email companyName',
    })
    .sort(sort)
    .skip(skip)
    .limit(limit)
    .lean();

  const totalSubscriptions = await ActiveSubscription.countDocuments(filter);

  success(res, 200, 'Active subscriptions fetched successfully', {
    data: subscriptions,
    currentPage: page,
    totalPages: Math.ceil(totalSubscriptions / limit),
    totalSubscriptions,
    limit,
  });
});

exports.getSubscriptionById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return error(res, 400, 'Invalid subscription ID');
  }
  const subscription = await ActiveSubscription.findById(id)
    .populate('plan')
    .populate({
      path: 'subscriber',
      select: 'name email companyName phone',
    })
    .lean();
  if (!subscription) {
    return error(res, 404, 'Subscription not found');
  }

  success(res, 200, 'Subscription details fetched successfully', subscription);
});
