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
const emailService = require('../helper/emailService');
const PaymentTransaction = require('../models/paymentTransaction');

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
    data: plans,
  });
});

/**
 * @description Creates a new subscription for a user, entity, or organisation.
 * This is the entry point for the subscription process and will involve payment gateway integration.
 * @route POST /api/v1/subscriptions/subscribe
 * @access Private (Authenticated User/Entity/Org)
 */
exports.createSubscription = asyncErrorHandler(async (req, res) => {
  const { planId } = req.body;
  const user = req.user;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createSubscription | User: ${user?.user_id || 'unknown'} | Details: Initiating subscription for plan ${planId}`,
  );

  try {
    const result = await subscriptionService.createSubscription(planId, user);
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
  const { newPlanId } = req.body;
  const user = req.user;

  try {
    const updatedSubscription = await subscriptionService.changeSubscription(
      subscriptionId,
      newPlanId,
      user,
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

  // Find the most recent active and valid subscription
  let subscription = await ActiveSubscription.findOne({
    subscriber: subscriberId,
    subscriberType: subscriberType,
    status: 'active',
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

  if (!subscription) {
    return success(res, 200, 'No active subscription found.', { data: null });
  }

  // Calculate generic quota tracking for the frontend
  let totalHours = null;
  let remainingHours = null;

  if (subscription.plan && subscription.plan.period) {
    const quota = pricingService.getQuotaForPlan(subscription.plan.period);
    if (quota) {
      totalHours = quota.maxHours;
      remainingHours = totalHours - (subscription.usedHours || 0);
    }
  }

  success(res, 200, 'Subscription status fetched successfully', {
    data: {
      ...subscription,
      totalHours,
      remainingHours,
    },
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
    const endDate = new Date(now);
    if (plan.period === 'month') {
      endDate.setMonth(now.getMonth() + 1);
    } else if (plan.period === 'year') {
      endDate.setFullYear(now.getFullYear() + 1);
    } else if (plan.period === 'week') {
      endDate.setDate(now.getDate() + 7);
    } else if (plan.period === 'day') {
      endDate.setDate(now.getDate() + 1);
    } else {
      endDate.setDate(now.getDate() + 30); // Default to 30 days
    }

    const newActiveSubscription = new ActiveSubscription({
      plan: planId,
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: 'active',
      startDate: now,
      endDate: endDate,
      nextBillingDate: endDate,
      paymentGatewaySubscriptionId: `manual_${Date.now()}`,
      paymentHistory: [
        {
          paymentId: `manual_${Date.now()}`,
          amount: plan.planPrice,
          currency: 'INR',
          method: 'manual',
          status: 'captured',
          date: now,
        },
      ],
    });

    await newActiveSubscription.save({ session });

    // Also create a PaymentTransaction so it appears in unified history
    await PaymentTransaction.create([{
      orderId: `manual_order_${Date.now()}`,
      paymentId: `manual_${Date.now()}`,
      amount: plan.planPrice,
      finalAmount: plan.planPrice,
      currency: 'INR',
      status: 'completed',
      type: 'subscription',
      user: subscriberId,
      timestamp: now,
    }], { session });

    subscriber.activeSubscription = newActiveSubscription._id;
    await subscriber.save({ session });

    await session.commitTransaction();
    session.endSession();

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

    // Update subscription status to active
    subscription.status = 'active';
    subscription.paymentDetails = {
      paymentId: razorpay_payment_id,
      subscriptionId: razorpay_subscription_id || null,
      orderId: razorpay_order_id || null,
      signature: razorpay_signature,
      amount: payment.amount / 100,
      currency: payment.currency,
      method: payment.method,
      bank: payment.bank,
      card_id: payment.card_id,
      created_at: new Date(payment.created_at * 1000),
    };

    subscription.paymentHistory.push({
      paymentId: razorpay_payment_id,
      amount: payment.amount / 100,
      currency: payment.currency,
      method: payment.method,
      status: 'captured',
      date: new Date(payment.created_at * 1000),
    });

    // Create a generic PaymentTransaction for unified history
    await PaymentTransaction.create([{
      orderId: razorpay_order_id || `order_sub_${Date.now()}`,
      paymentId: razorpay_payment_id,
      amount: payment.amount / 100,
      finalAmount: payment.amount / 100,
      currency: payment.currency,
      status: 'completed',
      type: 'subscription',
      user: subscription.subscriber,
      timestamp: new Date(payment.created_at * 1000),
    }], { session });

    // Calculate end date based on plan period
    const plan = await Plan.findById(subscription.plan).session(session);
    if (!plan) {
      throw new ErrorHandler('Associated plan not found.', 404);
    }

    const now = new Date();
    const endDate = new Date(now);
    if (plan.period === 'month') {
      endDate.setMonth(now.getMonth() + 1);
    } else if (plan.period === 'year') {
      endDate.setFullYear(now.getFullYear() + 1);
    } else if (plan.period === 'week') {
      endDate.setDate(now.getDate() + 7);
    } else if (plan.period === 'day') {
      endDate.setDate(now.getDate() + 1);
    } else {
      endDate.setDate(now.getDate() + 30);
    }

    subscription.startDate = now;
    subscription.endDate = endDate;
    subscription.nextBillingDate = endDate;

    await subscription.save({ session });

    // Update the subscriber's activeSubscription field
    const subscriberModel = mongoose.model(subscription.subscriberType);
    const subscriber = await subscriberModel.findById(subscription.subscriber).session(session);
    if (subscriber) {
      subscriber.activeSubscription = subscription._id;
      await subscriber.save({ session });
    }

    // If this is an upgrade (has previousPlan), cancel the old active subscription
    if (subscription.previousPlan) {
      const oldSubscription = await ActiveSubscription.findOne({
        subscriber: subscription.subscriber,
        subscriberType: subscription.subscriberType,
        status: 'active',
        _id: { $ne: subscription._id }
      }).session(session);

      if (oldSubscription) {
        oldSubscription.status = 'upgraded';
        await oldSubscription.save({ session });
        
        // Cancel on Razorpay asynchronously outside transaction
        if (oldSubscription.paymentGatewaySubscriptionId && oldSubscription.paymentGatewaySubscriptionId !== 'FREE_PLAN') {
          razorpayService.cancelSubscription(oldSubscription.paymentGatewaySubscriptionId).catch(err => {
            logger.error(`[TRANSACTION] Failed to cancel old Razorpay subscription ${oldSubscription.paymentGatewaySubscriptionId}: ${err.message}`);
          });
        }
      }
    }

    // Award Credit Points for Professional Users
    if (subscription.subscriberType === 'User') {
      let pointsToAdd = 0;
      if (plan.period === 'day') pointsToAdd = 150;
      else if (plan.period === 'week') pointsToAdd = 450;
      else if (plan.period === 'month') pointsToAdd = 1250;

      if (pointsToAdd > 0) {
        await CreditPoint.create(
          [
            {
              userId: subscription.subscriber,
              source: 'SUBSCRIPTION',
              sourceId: subscription._id,
              points: pointsToAdd,
              amount: 0,
              status: 'ACTIVE',
              remarks: `Credits from ${plan.name}`,
            },
          ],
          { session },
        );
      }
    }

    await session.commitTransaction();
    session.endSession();

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: verifySubscriptionPayment | Status: Success | Details: Subscription ${subscriptionId} activated`,
    );

    let subscriberEmail;
    if (subscription.subscriberType === 'User') {
      subscriberEmail = subscriber?.email;
    } else if (subscription.subscriberType === 'Entity') {
      subscriberEmail = subscriber?.contactPersonEmail || subscriber?.email;
    } else if (subscription.subscriberType === 'Organisation') {
      subscriberEmail = subscriber?.contactEmail || subscriber?.email;
    }

    if (subscriberEmail) {
      emailService.sendEmail(
        subscriberEmail,
        'Subscription Activated',
        'subscription_notification',
        {
          title: 'Subscription Activated',
          name: subscriber?.name || subscriber?.companyName || 'User',
          message: 'Your payment was successful and your subscription has been activated!',
          planName: plan ? plan.name : 'Subscription',
          year: new Date().getFullYear(),
          logo: process.env.LOGO_URL,
          roundLogo: process.env.ROUND_LOGO,
        }
      ).catch(err => logger.error(`[TRANSACTION] Failed to send activation email: ${err.message}`));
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
