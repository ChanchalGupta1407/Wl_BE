const ActiveSubscription = require('../models/activeSubscription');
const { error } = require('../utils/responseHandler');

/**
 * Middleware to check if a subscriber's plan includes a specific feature.
 * This should be used after the standard authentication middleware.
 *
 * @param {string} requiredFeature - The feature key to check for (e.g., 'event_listings').
 */
const checkFeature = (requiredFeature) => {
    return async (req, res, next) => {
        const { user } = req; // Assumes auth middleware attaches user object to req

        if (!user) {
            return error(res, 401, 'Authentication required.');
        }

        let subscriberId;
        let subscriberType;

        // Determine the subscriber based on the user's role
        if (user.role === 'professional') {
            subscriberId = user._id;
            subscriberType = 'User';
        } else if (user.role === 'entity_manager') {
            subscriberId = user.entity_id;
            subscriberType = 'Entity';
        } else if (user.role === 'organisation') {
            subscriberId = user.organisation_id; // Assuming this exists
            subscriberType = 'Organisation';
        } else if (user.role === 'admin') {
            // Admins have access to all features
            return next();
        }
        else {
            return error(res, 403, 'Your user role does not support subscription features.');
        }

        if (!subscriberId) {
            return error(res, 403, 'Could not identify a subscriber profile for your account.');
        }

        try {
            // Find the active subscription for the subscriber
            const subscription = await ActiveSubscription.findOne({
                subscriber: subscriberId,
                subscriberType: subscriberType,
                status: 'active'
            }).populate('plan');

            if (!subscription || !subscription.plan) {
                return error(res, 403, 'No active subscription found. Access denied.');
            }

            // Check if the plan's features include the required feature
            if (subscription.plan.features.includes(requiredFeature)) {
                // Attach subscription details to request for potential use in the controller
                req.subscription = subscription;
                return next();
            } else {
                return error(res, 403, `Your current plan does not include the '${requiredFeature}' feature. Please upgrade your plan.`);
            }
        } catch (err) {
            return error(res, 500, 'Error verifying subscription feature.', { error: err.message });
        }
    };
};

module.exports = { checkFeature };
