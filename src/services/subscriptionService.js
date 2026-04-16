const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');

const mongoose = require('mongoose');
const razorpayService = require('./razorpayService');
const emailService = require('../helper/emailService');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

class SubscriptionService {
  async createSubscription(planId, user) {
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

    // Only check for Razorpay plan ID if the plan is not free and is recurring
    if (plan.planPrice > 0 && plan.billingType === 'recurring' && !plan.razorpay_plan_id) {
      throw new Error(
        'Razorpay plan ID is missing for the selected plan. Please configure the plan in the database.',
      );
    }

    // Ensure subscriberId is valid before proceeding
    if (!subscriberId) {
      throw new Error('Subscriber ID could not be determined for the given user and plan type.');
    }

    // If the plan price is 0, directly activate the subscription without Razorpay interaction
    if (plan.planPrice === 0) {
      const newActiveSubscription = new ActiveSubscription({
        plan: planId,
        subscriber: subscriberId,
        subscriberType: subscriberType,
        status: 'active',
        billingType: plan.billingType,
        startDate: new Date(),
        endDate: null, // Or set a default end date for free plans if applicable
        paymentGatewaySubscriptionId: 'FREE_PLAN',
      });
      await newActiveSubscription.save();
      return { subscription: newActiveSubscription, plan: plan };
    }

    if (plan.billingType === 'one_time') {
      const razorpayOrder = await razorpayService.createRazorpayOrder(plan.planPrice);

      const newActiveSubscription = new ActiveSubscription({
        plan: planId,
        subscriber: subscriberId,
        subscriberType: subscriberType,
        status: 'pending_payment',
        billingType: 'one_time',
        paymentGatewayOrderId: razorpayOrder.id,
      });

      await newActiveSubscription.save();

      return {
        subscription: newActiveSubscription,
        razorpayOrder: razorpayOrder,
        plan: plan,
      };
    }

    const razorpaySubscription = await razorpayService.createSubscription(plan.razorpay_plan_id, {
      customer_notify: 1,
      total_count: 360, // Reduced to 360 to comply with Razorpay's 30-year limit for UPI payments
    });

    const newActiveSubscription = new ActiveSubscription({
      plan: planId,
      subscriber: subscriberId,
      subscriberType: subscriberType,
      status: 'pending_payment',
      billingType: 'recurring',
      paymentGatewaySubscriptionId: razorpaySubscription.id,
    });

    await newActiveSubscription.save();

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
      user.user_id && // Ensure user.user_id exists for professional users
      subscription.subscriber._id.toString() === user.user_id.toString()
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

  async changeSubscription(subscriptionId, newPlanId, user) {
    let subscription = await ActiveSubscription.findById(subscriptionId).populate('plan');

    if (!subscription) {
      throw new Error('Active subscription not found.');
    }

    // Now that we have subscription, we can populate subscriber
    subscription = await subscription.populate({
      path: 'subscriber',
      model: subscription.subscriberType,
    });

    if (!subscription) {
      throw new Error('Active subscription not found.');
    }

    let authenticatedSubscriberId;
    let authenticatedSubscriberType;

    if (user.role === 'professional') {
      authenticatedSubscriberId = user.user_id; // Use user.user_id for professionals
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
    if (authenticatedSubscriberId && subscription.subscriber) {
      // Ensure both exist
      if (
        subscription.subscriber._id.toString() === authenticatedSubscriberId.toString() &&
        subscription.subscriberType === authenticatedSubscriberType
      ) {
        isOwner = true;
      }
    }

    if (!isOwner) {
      throw new Error('You are not authorized to change this subscription.');
    }

    const newPlan = await Plan.findById(newPlanId);
    if (!newPlan || !newPlan.isActive) {
      throw new Error('New plan not found or is not active.');
    }

    // --- Proration Calculation ---
    const oldPlan = subscription.plan; // Already populated
    let proratedCredit = 0;
    let remainingDays = 0;

    if (subscription.startDate && subscription.endDate && oldPlan?.planPrice > 0) {
      const now = new Date();
      const endDate = new Date(subscription.endDate);
      const startDate = new Date(subscription.startDate);

      if (endDate > now) {
        // Calculate total days in the billing cycle
        const totalDays = Math.max(1, Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)));
        remainingDays = Math.max(0, Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)));

        // Remaining value of the old plan
        proratedCredit = Math.round((oldPlan.planPrice / totalDays) * remainingDays);
      }
    }

    // Cancel the old subscription on Razorpay
    if (
      subscription.paymentGatewaySubscriptionId &&
      subscription.paymentGatewaySubscriptionId !== 'FREE_PLAN'
    ) {
      await razorpayService.cancelSubscription(subscription.paymentGatewaySubscriptionId);
    }

    // Create a new subscription on Razorpay with the new plan
    const razorpayOptions = {
      customer_notify: 1,
      total_count: 360,
      notes: {},
    };

    // Pass proration info as Razorpay notes for reference
    if (proratedCredit > 0) {
      razorpayOptions.notes.prorated_credit = proratedCredit;
      razorpayOptions.notes.previous_plan = oldPlan.name;
      razorpayOptions.notes.remaining_days = remainingDays;
    }

    const razorpaySubscription = await razorpayService.createSubscription(
      newPlan.razorpay_plan_id,
      razorpayOptions,
    );

    // Update the subscription in the local database
    subscription.previousPlan = oldPlan._id;
    subscription.plan = newPlanId;
    subscription.status = 'pending_payment';
    subscription.paymentGatewaySubscriptionId = razorpaySubscription.id;

    // Store proration credit
    if (proratedCredit > 0) {
      subscription.proratedCredit = {
        amount: proratedCredit,
        fromPlan: oldPlan._id,
        calculatedAt: new Date(),
        remainingDays: remainingDays,
        applied: false,
      };
    }

    await subscription.save();

    // NOTE: Email notification is NOT sent here because the subscription is still
    // in 'pending_payment' status. The confirmation email is sent from the
    // 'subscription.charged' webhook handler after Razorpay confirms payment.

    return {
      subscription: subscription,
      razorpaySubscription: razorpaySubscription,
      plan: newPlan,
      proration: {
        credit: proratedCredit,
        remainingDays: remainingDays,
        previousPlan: oldPlan.name,
        newPlanPrice: newPlan.planPrice,
        effectivePrice: Math.max(0, newPlan.planPrice - proratedCredit),
      },
    };
  }
}

module.exports = new SubscriptionService();
