const Plan = require('../models/plan');
const ActiveSubscription = require('../models/activeSubscription');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');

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

    const plans = await Plan.find(filter);
    success(res, 200, 'Available subscription plans fetched successfully', { data: plans });
});

/**
 * @description Creates a new subscription for a user, entity, or organisation.
 * This is the entry point for the subscription process and will involve payment gateway integration.
 * @route POST /api/v1/subscriptions/subscribe
 * @access Private (Authenticated User/Entity/Org)
 */
exports.createSubscription = asyncErrorHandler(async (req, res) => {
    const { planId } = req.body;
    const { _id: userId, role, entity_id, organisation_id } = req.user; // Assuming user object is populated from auth middleware

    if (!isValidObjectId(planId)) {
        return error(res, 400, 'Invalid Plan ID.');
    }

    const plan = await Plan.findById(planId);
    if (!plan || !plan.isActive) {
        return error(res, 404, 'Plan not found or is not active.');
    }

    let subscriberId, subscriberType, subscriberModel;

    // Determine the subscriber based on the user's role and plan type
    if (plan.userType === 'individual' && role === 'professional') {
        subscriberId = userId;
        subscriberType = 'User';
        subscriberModel = await User.findById(userId);
    } else if (plan.userType === 'entity' && role === 'entity_manager') {
        subscriberId = entity_id;
        subscriberType = 'Entity';
        subscriberModel = await Entity.findById(entity_id);
    } else if (plan.userType === 'corporate' && role === 'organisation') {
        subscriberId = organisation_id;
        subscriberType = 'Organisation';
        subscriberModel = await Organisation.findById(organisation_id);
    } else {
        return error(res, 400, `This plan is not available for your user role ('${role}').`);
    }

    if (!subscriberModel) {
        return error(res, 404, 'Subscriber profile not found.');
    }

    // --- Payment Gateway Integration (Simulated) ---
    // In a real implementation, you would use the Razorpay SDK here.
    // const razorpay = new Razorpay({ key_id, key_secret });
    // const razorpaySubscription = await razorpay.subscriptions.create({
    //   plan_id: plan.razorpay_plan_id, // Plan must be created on Razorpay dashboard first
    //   customer_notify: 1,
    //   total_count: 12, // Example for a 1-year plan with monthly billing
    // });

    // For this simulation, we'll generate a fake gateway ID and payment link.
    const simulatedGatewaySubscriptionId = `sub_${Math.random().toString(36).substr(2, 9)}`;
    const simulatedPaymentLink = `https://checkout.razorpay.com/v1/checkout.html?subscription_id=${simulatedGatewaySubscriptionId}`;

    // --- End Simulation ---

    // Create the subscription in our database in a pending state
    const newActiveSubscription = new ActiveSubscription({
        plan: planId,
        subscriber: subscriberId,
        subscriberType: subscriberType,
        status: 'pending_payment',
        paymentGatewaySubscriptionId: simulatedGatewaySubscriptionId,
    });

    await newActiveSubscription.save();

    // Link the new active subscription to the subscriber model
    subscriberModel.activeSubscription = newActiveSubscription._id;
    await subscriberModel.save();

    success(res, 201, 'Subscription initiated successfully. Please complete payment.', {
        data: {
            subscriptionId: newActiveSubscription._id,
            paymentGatewaySubscriptionId: simulatedGatewaySubscriptionId,
            paymentLink: simulatedPaymentLink,
            plan: plan,
        }
    });
});

/**
 * @description Cancels an active subscription.
 * @route DELETE /api/v1/subscriptions/:subscriptionId/cancel
 * @access Private (Owner of the subscription)
 */
exports.cancelSubscription = asyncErrorHandler(async (req, res) => {
    const { subscriptionId } = req.params;
    // TODO: Add logic to verify ownership of the subscription

    if (!isValidObjectId(subscriptionId)) {
        return error(res, 400, 'Invalid Subscription ID.');
    }

    // TODO: Integrate with Razorpay to cancel the subscription on their end.

    const updatedSubscription = await ActiveSubscription.findByIdAndUpdate(
        subscriptionId,
        { status: 'cancelled', endDate: new Date() },
        { new: true }
    );

    if (!updatedSubscription) {
        return error(res, 404, 'Active subscription not found.');
    }

    success(res, 200, 'Subscription cancelled successfully', { data: updatedSubscription });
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

    const subscription = await ActiveSubscription.findOne({
        subscriber: subscriberId,
        subscriberType: subscriberType,
    }).populate('plan');

    if (!subscription) {
        return success(res, 200, 'No active subscription found.', { data: null });
    }

    success(res, 200, 'Subscription status fetched successfully', { data: subscription });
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

    if (!isValidObjectId(planId) || !isValidObjectId(subscriberId)) {
        return error(res, 400, 'Invalid Plan ID or Subscriber ID.');
    }
    if (!['User', 'Entity', 'Organisation'].includes(subscriberType)) {
        return error(res, 400, 'Invalid subscriber type.');
    }

    const plan = await Plan.findById(planId);
    if (!plan) {
        return error(res, 404, 'Plan not found.');
    }

    const subscriberModel = mongoose.model(subscriberType);
    const subscriber = await subscriberModel.findById(subscriberId);
    if (!subscriber) {
        return error(res, 404, `Subscriber of type '${subscriberType}' not found.`);
    }

    // Deactivate any existing subscription for the subscriber
    await ActiveSubscription.updateMany(
        { subscriber: subscriberId, subscriberType: subscriberType },
        { status: 'cancelled' }
    );

    const now = new Date();
    const endDate = new Date(now);
    if (plan.period === 'month') {
        endDate.setMonth(now.getMonth() + 1);
    } else if (plan.period === 'year') {
        endDate.setFullYear(now.getFullYear() + 1);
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
    });

    await newActiveSubscription.save();

    subscriber.activeSubscription = newActiveSubscription._id;
    await subscriber.save();

    success(res, 200, 'Subscription manually activated successfully', { data: newActiveSubscription });
});
