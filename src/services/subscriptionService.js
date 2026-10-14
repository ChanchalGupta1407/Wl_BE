const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');

const mongoose = require('mongoose');
const razorpayService = require('./razorpayService');
const { agenda } = require('../agenda/agendaManager');
const { calculateSubscriptionProration } = require('../utils/subscriptionProration');
const { finalizeSubscription, calculateEndDate } = require('./subscriptionFinalizationService');
const { isPricingOptionFreeTrial, resolveTrialEndDate } = require('./freeTrialOfferService');
const { isRazorpayAutoDebitSupported } = require('./subscriptionDateUtils');

const resolveRefId = (ref) => {
  if (!ref) return null;
  if (ref._id) return ref._id;
  return ref;
};

class SubscriptionService {
  /**
   * Retrieves the current active subscription for a given subscriber.
   * Considers both 'active' and 'pending_cancellation' statuses.
   * @param {string} subscriberId - The ID of the subscriber
   * @param {string} subscriberType - The type of subscriber (User, Entity, Organisation)
   */
  async getActiveSubscription(subscriberId, subscriberType) {
    if (!subscriberId || !subscriberType) return null;
    return await ActiveSubscription.findOne({
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: { $in: ['active', 'pending_cancellation'] },
      $or: [{ endDate: { $gt: new Date() } }, { endDate: null }],
    }).populate('plan');
  }

  async createSubscription(planId, user, pricingOptionId = null) {
    const plan = await Plan.findById(planId);
    if (!plan || !plan.isActive) {
      throw new Error('Plan not found or is not active.');
    }

    const { user_id: userId, role, entity_id, organisation_id } = user;

    let subscriberId;
    let subscriberType;

    if (plan.userType === 'individual') {
      subscriberId = userId;
      subscriberType = 'User';
    } else if (plan.userType === 'entity') {
      subscriberId = entity_id;
      subscriberType = 'Entity';
    } else if (plan.userType === 'corporate') {
      subscriberId = organisation_id;
      subscriberType = 'Organisation';
    } else if (plan.userType === 'professional') {
      subscriberId = userId;
      subscriberType = 'User';
    } else {
      throw new Error('Invalid plan user type.');
    }

    let selectedPricingOption = null;
    if (pricingOptionId && plan.pricingOptions && plan.pricingOptions.length > 0) {
      selectedPricingOption = plan.pricingOptions.id(pricingOptionId);
      if (!selectedPricingOption) {
        selectedPricingOption = plan.pricingOptions.find(
          (opt) => String(opt._id) === String(pricingOptionId),
        );
      }
      if (!selectedPricingOption) {
        throw new Error('Invalid pricing option selected.');
      }
    }

    // Ensure subscriberId is valid before proceeding
    if (!subscriberId) {
      throw new Error('Subscriber ID could not be determined for the given user and plan type.');
    }

    const priceToCharge = selectedPricingOption ? selectedPricingOption.price : plan.planPrice;

    const resolveCheckoutRazorpayPlanId = () => {
      if (selectedPricingOption?.razorpay_plan_id) {
        return selectedPricingOption.razorpay_plan_id;
      }
      return plan.razorpay_plan_id;
    };

    // Recurring paid checkout needs a Razorpay plan (plan-level or per pricing row for entity)
    if (plan.billingType === 'recurring' && Number(priceToCharge) > 0 && !resolveCheckoutRazorpayPlanId()) {
      throw new Error(
        'Razorpay plan ID is missing for the selected plan. Please configure the plan in the database.',
      );
    }

    // Free plan or free pricing option — activate immediately (free trial / trial offer)
    if (Number(priceToCharge) === 0) {
      const newActiveSubscription = new ActiveSubscription({
        plan: planId,
        pricingOptionId: selectedPricingOption ? selectedPricingOption._id : undefined,
        subscriber: subscriberId,
        subscriberType: subscriberType,
        status: 'pending_payment',
        billingType: selectedPricingOption ? 'one_time' : plan.billingType,
        paymentGatewaySubscriptionId: 'FREE_PLAN',
      });

      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        await newActiveSubscription.save({ session });
        const planForFinalize = plan.toObject();
        const activationStart = new Date();
        const computedEnd = resolveTrialEndDate(
          activationStart,
          planForFinalize,
          selectedPricingOption ? selectedPricingOption._id : null,
        );
        if (computedEnd) {
          planForFinalize._customExpiryDate = computedEnd;
        }
        await finalizeSubscription({
          subscription: newActiveSubscription,
          plan: planForFinalize,
          paymentDetails: null,
          session,
        });
        if (newActiveSubscription.endDate) {
          newActiveSubscription.trialEndDate = newActiveSubscription.endDate;
          await newActiveSubscription.save({ session });
        }
        await session.commitTransaction();
      } catch (err) {
        await session.abortTransaction();
        throw err;
      } finally {
        session.endSession();
      }

      return { subscription: newActiveSubscription, plan: plan };
    }

    const useOneTimeCheckout =
      plan.billingType === 'one_time' || !isRazorpayAutoDebitSupported(plan.period, 'month');

    if (useOneTimeCheckout) {
      const razorpayOrder = await razorpayService.createRazorpayOrder(priceToCharge);

      const newActiveSubscription = new ActiveSubscription({
        plan: planId,
        pricingOptionId: selectedPricingOption ? selectedPricingOption._id : undefined,
        subscriber: subscriberId,
        subscriberType: subscriberType,
        status: 'pending_payment',
        billingType: 'one_time',
        paymentGatewayOrderId: razorpayOrder.id,
      });

      await newActiveSubscription.save();

      if (agenda) {
        agenda.schedule('in 15 minutes', 'subscription_recovery', {
          subscriptionId: newActiveSubscription._id,
        });
      }

      return {
        subscription: newActiveSubscription,
        razorpayOrder: razorpayOrder,
        plan: plan,
      };
    }

    const newActiveSubscription = new ActiveSubscription({
      plan: planId,
      pricingOptionId: selectedPricingOption ? selectedPricingOption._id : undefined,
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: 'pending_payment',
      billingType: 'recurring',
      autoRenewEnabled: true,
    });

    await newActiveSubscription.save();

    const checkoutRazorpayPlanId = resolveCheckoutRazorpayPlanId();
    const razorpaySubscription = await razorpayService.createSubscription(checkoutRazorpayPlanId, {
      customer_notify: 1,
      total_count: 360, // Reduced to 360 to comply with Razorpay's 30-year limit for UPI payments
      notes: {
        workleisureSubscriptionId: String(newActiveSubscription._id),
        planId: String(planId),
        subscriberType,
      },
    });

    newActiveSubscription.paymentGatewaySubscriptionId = razorpaySubscription.id;
    newActiveSubscription.razorpaySubscriptionStatus = razorpaySubscription.status;
    await newActiveSubscription.save();

    if (agenda) {
      agenda.schedule('in 15 minutes', 'subscription_recovery', {
        subscriptionId: newActiveSubscription._id,
      });
    }

    return {
      subscription: newActiveSubscription,
      razorpaySubscription: razorpaySubscription, // Return the Razorpay subscription object to the frontend
      plan: plan,
    };
  }

  async cancelSubscription(subscriptionId, user) {
    const subscription = await ActiveSubscription.findById(subscriptionId).populate('subscriber');

    if (!subscription) {
      throw new Error('Active subscription not found.');
    }

    // Determine if the authenticated user is the owner of the subscription
    let isOwner = false;
    if (
      subscription.subscriberType === 'User' &&
      (user.user_id || user._id) && // Ensure user ID exists
      subscription.subscriber._id.toString() === (user.user_id || user._id).toString()
    ) {
      isOwner = true;
    } else if (
      subscription.subscriberType === 'Entity' &&
      user.entity_id && // Ensure user.entity_id exists
      subscription.subscriber._id.toString() === user.entity_id.toString()
    ) {
      isOwner = true;
    } else if (
      subscription.subscriberType === 'Organisation' &&
      user.organisation_id && // Ensure user.organisation_id exists
      subscription.subscriber._id.toString() === user.organisation_id.toString()
    ) {
      isOwner = true;
    }

    if (!isOwner) {
      throw new Error('You are not authorized to cancel this subscription.');
    }

    // Guard the Razorpay cancellation call
    if (
      subscription.paymentGatewaySubscriptionId &&
      subscription.paymentGatewaySubscriptionId !== 'FREE_PLAN'
    ) {
      await razorpayService.cancelSubscription(subscription.paymentGatewaySubscriptionId, true);
    }

    subscription.status = 'pending_cancellation';
    await subscription.save();

    return subscription;
  }

  async changeSubscription(subscriptionId, newPlanId, user, pricingOptionId = null) {
    let subscription = await ActiveSubscription.findById(subscriptionId).populate('plan');

    if (!subscription) {
      throw new Error('Active subscription not found.');
    }

    const subscriberRefId = subscription.subscriber;

    // Now that we have subscription, we can populate subscriber
    subscription = await subscription.populate({
      path: 'subscriber',
      model: subscription.subscriberType,
    });

    if (!subscription) {
      throw new Error('Active subscription not found.');
    }

    const subscriberIdForDb = resolveRefId(subscription.subscriber) || subscriberRefId;
    if (!subscriberIdForDb) {
      throw new Error('Subscription subscriber could not be resolved.');
    }

    let authenticatedSubscriberId;
    let authenticatedSubscriberType;

    if (user.role === 'professional') {
      authenticatedSubscriberId = user.user_id || user._id; // Robust user ID check
      authenticatedSubscriberType = 'User';
    } else if (user.role === 'entity_manager') {
      authenticatedSubscriberId = user.entity_id;
      authenticatedSubscriberType = 'Entity';
    } else if (user.role === 'organisation') {
      authenticatedSubscriberId = user.organisation_id;
      authenticatedSubscriberType = 'Organisation';
    } else {
      throw new Error('Unauthorized role for subscription change.');
    }

    // Determine if the authenticated user is the owner of the subscription
    let isOwner = false;
    if (
      authenticatedSubscriberId &&
      subscriberIdForDb &&
      subscriberIdForDb.toString() === authenticatedSubscriberId.toString() &&
      subscription.subscriberType === authenticatedSubscriberType
    ) {
      isOwner = true;
    }

    if (!isOwner) {
      throw new Error('You are not authorized to change this subscription.');
    }

    if (!['active', 'pending_cancellation'].includes(subscription.status)) {
      throw new Error(
        'Only an active subscription can be changed. Please purchase the new plan instead.',
      );
    }

    const newPlan = await Plan.findById(newPlanId);
    if (!newPlan || !newPlan.isActive) {
      throw new Error('New plan not found or is not active.');
    }

    let selectedPricingOption = null;
    if (pricingOptionId && newPlan.pricingOptions && newPlan.pricingOptions.length > 0) {
      selectedPricingOption = newPlan.pricingOptions.id(pricingOptionId);
      if (!selectedPricingOption) {
        selectedPricingOption = newPlan.pricingOptions.find(
          (opt) => String(opt._id) === String(pricingOptionId),
        );
      }
      if (!selectedPricingOption) {
        throw new Error('Invalid pricing option selected.');
      }
    }

    // --- Proration Calculation ---
    const previousPlanId = resolveRefId(subscription.plan);
    let oldPlan =
      subscription.plan && typeof subscription.plan === 'object' && subscription.plan.name
        ? subscription.plan
        : null;
    if (!oldPlan && previousPlanId) {
      oldPlan = await Plan.findById(previousPlanId);
    }

    let customProrationPlan = { ...newPlan.toObject() };
    if (selectedPricingOption) {
      customProrationPlan.planPrice = selectedPricingOption.price;
      const resolvedEnd = resolveTrialEndDate(new Date(), newPlan, selectedPricingOption._id);
      if (resolvedEnd) {
        customProrationPlan._customExpiryDate = resolvedEnd;
      } else if (selectedPricingOption.duration) {
        const months = parseInt(selectedPricingOption.duration, 10);
        if (!isNaN(months)) {
          customProrationPlan.period = `${months} months`;
        }
      }
    }

    const { proratedCredit, remainingDays, effectivePrice } = calculateSubscriptionProration({
      startDate: subscription.startDate,
      endDate: subscription.endDate,
      oldPlan,
      newPlan: customProrationPlan,
    });

    // Do NOT cancel the old subscription on Razorpay here.
    // It will be cancelled in verifySubscriptionPayment once the new payment is verified.

    let newPaymentGatewaySubscriptionId;
    let razorpayOrder = null;
    let razorpaySubscription = null;
    const useOneTimeCheckout = newPlan.billingType === 'one_time' || proratedCredit > 0;

    if (effectivePrice === 0) {
      const newActiveSubscription = new ActiveSubscription({
        plan: newPlanId,
        pricingOptionId: selectedPricingOption ? selectedPricingOption._id : undefined,
        subscriber: subscriberIdForDb,
        subscriberType: subscription.subscriberType,
        status: 'pending_payment',
        billingType: selectedPricingOption ? 'one_time' : newPlan.billingType,
        previousPlan: previousPlanId || undefined,
      });

      if (proratedCredit > 0) {
        newActiveSubscription.proratedCredit = {
          amount: proratedCredit,
          fromPlan: previousPlanId || undefined,
          calculatedAt: new Date(),
          remainingDays,
          applied: true,
        };
      }

      await newActiveSubscription.save();

      const session = await mongoose.startSession();
      session.startTransaction();
      try {
        await finalizeSubscription({
          subscription: newActiveSubscription,
          plan: newPlan,
          paymentDetails: null,
          session,
        });
        await session.commitTransaction();
      } catch (err) {
        await session.abortTransaction();
        throw err;
      } finally {
        session.endSession();
      }

      return {
        subscription: newActiveSubscription,
        plan: newPlan,
        proration: {
          credit: proratedCredit,
          remainingDays,
          previousPlan: oldPlan?.name || 'Previous plan',
          newPlanPrice: newPlan.planPrice,
          effectivePrice: 0,
        },
      };
    }

    if (useOneTimeCheckout) {
      razorpayOrder = await razorpayService.createRazorpayOrder(effectivePrice);
      newPaymentGatewaySubscriptionId = razorpayOrder.id;
    } else {
      const razorpayOptions = {
        customer_notify: 1,
        total_count: 360,
        notes: {},
      };

      const upgradeRazorpayPlanId =
        selectedPricingOption?.razorpay_plan_id || newPlan.razorpay_plan_id;
      if (!upgradeRazorpayPlanId) {
        throw new Error(
          'Razorpay plan ID is missing for the selected plan. Please configure the plan in the database.',
        );
      }
      razorpaySubscription = await razorpayService.createSubscription(
        upgradeRazorpayPlanId,
        razorpayOptions,
      );
      newPaymentGatewaySubscriptionId = razorpaySubscription.id;
    }

    // Create a NEW subscription in the local database for the upgrade
    const newActiveSubscription = new ActiveSubscription({
      plan: newPlanId,
      pricingOptionId: selectedPricingOption ? selectedPricingOption._id : undefined,
      subscriber: subscriberIdForDb,
      subscriberType: subscription.subscriberType,
      status: 'pending_payment',
      billingType: useOneTimeCheckout ? 'one_time' : newPlan.billingType,
      autoRenewEnabled: !useOneTimeCheckout && newPlan.billingType === 'recurring',
      previousPlan: previousPlanId || undefined,
    });

    if (useOneTimeCheckout) {
      newActiveSubscription.paymentGatewayOrderId = newPaymentGatewaySubscriptionId;
    } else {
      newActiveSubscription.paymentGatewaySubscriptionId = newPaymentGatewaySubscriptionId;
    }

    // Store proration credit
    if (proratedCredit > 0) {
      newActiveSubscription.proratedCredit = {
        amount: proratedCredit,
        fromPlan: previousPlanId || undefined,
        calculatedAt: new Date(),
        remainingDays: remainingDays,
        applied: false,
      };
    }

    await newActiveSubscription.save();

    if (agenda) {
      agenda.schedule('in 15 minutes', 'subscription_recovery', {
        subscriptionId: newActiveSubscription._id,
      });
    }

    // NOTE: Email notification is NOT sent here because the subscription is still
    // in 'pending_payment' status. The confirmation email is sent from the
    // 'subscription.charged' webhook handler after Razorpay confirms payment.

    const returnObj = {
      subscription: newActiveSubscription,
      plan: newPlan,
      proration: {
        credit: proratedCredit,
        remainingDays: remainingDays,
        previousPlan: oldPlan?.name || 'Previous plan',
        newPlanPrice: newPlan.planPrice,
        effectivePrice,
      },
    };

    if (useOneTimeCheckout) {
      returnObj.razorpayOrder = razorpayOrder;
    } else {
      returnObj.razorpaySubscription = razorpaySubscription;
    }

    return returnObj;
  }
}

module.exports = new SubscriptionService();
