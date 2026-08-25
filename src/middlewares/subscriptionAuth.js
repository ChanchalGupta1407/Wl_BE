const ActiveSubscription = require('../models/activeSubscription');
const subscriptionService = require('../services/subscriptionService');
const { hasPlanCapability } = require('../services/planRulesService');
const { error } = require('../utils/responseHandler');
const logger = require('../utils/logger');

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
    } else {
      return error(res, 403, 'Your user role does not support subscription features.');
    }

    if (!subscriberId) {
      return error(res, 403, 'Could not identify a subscriber profile for your account.');
    }

    try {
      // Find the active subscription for the subscriber using the shared utility
      const subscription = await subscriptionService.getActiveSubscription(
        subscriberId,
        subscriberType,
      );

      if (!subscription || !subscription.plan) {
        return error(res, 403, 'No active subscription found. Access denied.');
      }

      // Check if the plan's features include the required feature
      if (subscription.plan.features.includes(requiredFeature)) {
        // Attach subscription details to request for potential use in the controller
        req.subscription = subscription;
        return next();
      } else {
        return error(
          res,
          403,
          `Your current plan does not include the '${requiredFeature}' feature. Please upgrade your plan.`,
        );
      }
    } catch (err) {
      return error(res, 500, 'Error verifying subscription feature.', {
        error: err.message,
      });
    }
  };
};

/**
 * Middleware to check if a subscriber has at least the required plan tier,
 * OR has an active/confirmed booking at this moment.
 * Useful for networking tabs, event access, etc.
 *
 * @param {number} minTier - The minimum plan tier required (e.g., 2 for Pro, 3 for Elite).
 */
const gateByTierOrBooking = (minTier = 2) => {
  return async (req, res, next) => {
    const { user } = req;

    if (!user) {
      return error(res, 401, 'Authentication required.');
    }

    if (user.role === 'admin') return next();

    // 1. Check for Active Subscription that meets the tier requirement
    let subscriberId;
    let subscriberType;

    if (user.role === 'professional') {
      subscriberId = user.user_id || user._id;
      subscriberType = 'User';
    } else if (user.role === 'entity_manager') {
      subscriberId = user.entity_id;
      subscriberType = 'Entity';
    } else if (user.role === 'organisation') {
      subscriberId = user.organisation_id;
      subscriberType = 'Organisation';
    } else {
      return error(res, 403, 'Your user role does not support these features.');
    }

    try {
      const subscription = await subscriptionService.getActiveSubscription(
        subscriberId,
        subscriberType,
      );

      logger.info(
        `[gateByTierOrBooking] subscriberId=${subscriberId}, subscriberType=${subscriberType}, minTier=${minTier}`,
      );
      if (subscription) {
        logger.info(
          `[gateByTierOrBooking] Found subscription: status=${subscription.status}, plan=${subscription.plan?.name}, planTier=${subscription.plan?.tier}, planPeriod=${subscription.plan?.period}, endDate=${subscription.endDate}`,
        );
      } else {
        logger.info(
          `[gateByTierOrBooking] No active subscription found for subscriber ${subscriberId}`,
        );
      }

      if (subscription && subscription.plan && subscription.plan.tier >= minTier) {
        req.subscription = subscription;
        return next();
      }

      // 2. If no valid subscription tier, check for an active booking right now
      if (user.role === 'professional' && subscriberId) {
        const Booking = require('../models/booking');
        const now = new Date();
        const gracePeriodMs = 30 * 60 * 1000; // 30 minutes
        const nowPlusGrace = new Date(now.getTime() + gracePeriodMs);
        
        const query = {
          user_id: subscriberId,
          booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
          starts_at: { $lte: nowPlusGrace },
          ends_at: { $gte: now },
        };

        // Enforce venue-specific check if a venue/entity ID is provided in the request parameters
        if (req.params.venueId) {
          query.entity_id = req.params.venueId;
        } else if (req.params.entityId) {
          query.entity_id = req.params.entityId;
        }

        const activeBooking = await Booking.findOne(query);

        logger.info(
          `[gateByTierOrBooking] Active booking check: ${activeBooking ? 'found' : 'none'}`,
        );

        if (activeBooking) {
          req.activeBooking = activeBooking;
          return next();
        }
      }

      return error(
        res,
        403,
        `Access denied. Requires either an active booking currently or a Tier ${minTier}+ subscription plan.`,
      );
    } catch (err) {
      return error(res, 500, 'Error verifying access privileges.', {
        error: err.message,
      });
    }
  };
};

/**
 * Gate routes by a plan.config capability (e.g. canAccessNetworking).
 * Optionally falls back to tier >= minTier, or an active in-window booking.
 */
const gateByPlanCapability = (capabilityKey, { minTier = null, allowActiveBooking = true } = {}) => {
  return async (req, res, next) => {
    const { user } = req;

    if (!user) {
      return error(res, 401, 'Authentication required.');
    }

    if (user.role === 'admin') return next();

    let subscriberId;
    let subscriberType;

    if (user.role === 'professional') {
      subscriberId = user.user_id || user._id;
      subscriberType = 'User';
    } else if (user.role === 'entity_manager') {
      subscriberId = user.entity_id;
      subscriberType = 'Entity';
    } else if (user.role === 'organisation') {
      subscriberId = user.organisation_id;
      subscriberType = 'Organisation';
    } else {
      return error(res, 403, 'Your user role does not support these features.');
    }

    try {
      const subscription = await subscriptionService.getActiveSubscription(
        subscriberId,
        subscriberType,
      );

      if (subscription?.plan) {
        if (hasPlanCapability(subscription.plan, capabilityKey)) {
          req.subscription = subscription;
          return next();
        }
        if (minTier != null && subscription.plan.tier >= minTier) {
          req.subscription = subscription;
          return next();
        }
      }

      if (allowActiveBooking && user.role === 'professional' && subscriberId) {
        const Booking = require('../models/booking');
        const now = new Date();
        const gracePeriodMs = 30 * 60 * 1000;
        const nowPlusGrace = new Date(now.getTime() + gracePeriodMs);

        const query = {
          user_id: subscriberId,
          booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
          starts_at: { $lte: nowPlusGrace },
          ends_at: { $gte: now },
        };

        if (req.params.venueId) query.entity_id = req.params.venueId;
        else if (req.params.entityId) query.entity_id = req.params.entityId;

        const activeBooking = await Booking.findOne(query);
        if (activeBooking) {
          req.activeBooking = activeBooking;
          return next();
        }
      }

      return error(
        res,
        403,
        'Your current subscription plan does not include this feature. Please upgrade your plan.',
      );
    } catch (err) {
      return error(res, 500, 'Error verifying access privileges.', {
        error: err.message,
      });
    }
  };
};

module.exports = { checkFeature, gateByTierOrBooking, gateByPlanCapability };
