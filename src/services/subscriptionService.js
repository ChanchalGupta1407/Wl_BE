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

    // Only check for Razorpay plan ID if the plan is not free
    if (plan.planPrice > 0 && !plan.razorpay_plan_id) {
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
        startDate: new Date(),
        endDate: null, // Or set a default end date for free plans if applicable
        paymentGatewaySubscriptionId: 'FREE_PLAN',
      });
      await newActiveSubscription.save();
      return { subscription: newActiveSubscription, plan: plan };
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
      subscription.subscriber.toString() === user.user_id.toString()
    ) {
      isOwner = true;
    } else if (
      subscription.subscriberType === 'Entity' &&
      user.entity_id && // Ensure user.entity_id exists
      subscription.subscriber.toString() === user.entity_id.toString()
    ) {
      isOwner = true;
    } else if (
      subscription.subscriberType === 'Organisation' &&
      user.organisation_id && // Ensure user.organisation_id exists
      subscription.subscriber.toString() === user.organisation_id.toString()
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
      await razorpayService.cancelSubscription(subscription.paymentGatewaySubscriptionId);
    }

    subscription.status = 'cancelled';
    subscription.endDate = new Date();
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
    if (authenticatedSubscriberId && subscription.subscriber) { // Ensure both exist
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

    let result = { subscription: subscription, plan: newPlan };

    // If upgrading to a more expensive plan, create a new order for the difference
    if (newPlan.planPrice > subscription.plan.planPrice) {
      const amountToPay = newPlan.planPrice - subscription.plan.planPrice;
      const order = await razorpayService.createRazorpayOrder(amountToPay, 'INR');

      subscription.plan = newPlanId;
      subscription.status = 'pending_payment'; // Set to pending payment
      subscription.firstPaymentOrderId = order.id; // Store order ID for verification
      await subscription.save();

      result.order = order;
    } else if (newPlan.planPrice === 0) {
      // If changing to a free plan, directly activate and update Razorpay subscription if it exists
      if (subscription.paymentGatewaySubscriptionId && subscription.paymentGatewaySubscriptionId !== 'FREE_PLAN') {
        await razorpayService.cancelSubscription(subscription.paymentGatewaySubscriptionId);
      }
      subscription.plan = newPlanId;
      subscription.status = 'active';
      subscription.paymentGatewaySubscriptionId = 'FREE_PLAN';
      subscription.startDate = new Date();
      subscription.endDate = null; // Or set a default end date for free plans if applicable
      await subscription.save();
    } else {
      if (!newPlan.razorpay_plan_id) {
        throw new Error(
          'Razorpay plan ID is missing for the new plan. Please configure the plan in the database.',
        );
      }
      // Check if the current subscription is active before attempting to update Razorpay subscription
      if (subscription.status !== 'active') {
        throw new Error('Cannot change subscription when current subscription is not active.');
      }

      // Fetch actual Razorpay subscription status
      const razorpaySubscription = await razorpayService.fetchSubscription(
        subscription.paymentGatewaySubscriptionId,
      );

      if (
        !['active', 'authenticated'].includes(razorpaySubscription.status)
      ) {
        throw new Error(
          `Razorpay subscription is not in an active or authenticated state. Current status: ${razorpaySubscription.status}`,
        );
      }

      // If downgrading or changing to a paid plan of equal or lesser value, update directly
      const updatedRazorpaySubscription = await razorpayService.updateSubscription(
        subscription.paymentGatewaySubscriptionId,
        newPlan.razorpay_plan_id,
      );

      subscription.plan = newPlanId;
      subscription.status = updatedRazorpaySubscription.status;
      await subscription.save();
    }

    // Send email notification
    let subscriberEmail;
    if (subscription.subscriberType === 'User') {
      subscriberEmail = subscription.subscriber.email;
    } else if (subscription.subscriberType === 'Entity') {
      subscriberEmail = subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
    } else if (subscription.subscriberType === 'Organisation') {
      subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
    }

    if (subscriberEmail) {
      await emailService.sendEmail(
        subscriberEmail,
        'Subscription Plan Changed',
        `Your subscription plan has been successfully changed to ${newPlan.name}.`,
      );
    }

    return result;
  }
}

module.exports = new SubscriptionService();
