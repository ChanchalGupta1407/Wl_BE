const User = require("../models/user");
const Booking = require("../models/booking");
const Entity = require("../models/entity");
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');

/**
 * @description Retrieves dashboard-specific data based on the authenticated user's role.
 * Provides different metrics for administrators, referral partners, and entity managers.
 * @route GET /api/dashboard
 * @param {object} req - The request object containing user information (user_id, role, restautant_id) from the authenticated session.
 * @param {object} res - The response object.
 */
exports.getDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id, entity_id } = req.user;

  if (!isValidObjectId(user_id)) {
    return error(res, 400, 'Invalid User ID.');
  }

  const user = await User.findById(user_id);

  if (user.role == "admin") {
    const totalUsersVisited = await User.countDocuments();
    const totalEntityOnboarded = await Entity.countDocuments();
    const activeEntity = await Entity.countDocuments({
      activity_status: "Active",
    });
    const deactiveEntity = await Entity.countDocuments({
      activity_status: "Deactive",
    });
    const totalBookings = await Booking.countDocuments();
    const totalVisitorsToday = await User.countDocuments({
      visiting_date: { $gte: new Date().setHours(0, 0, 0, 0) },
    });

    success(res, 200, "Fetched Dashboard data for admin", {
      body: {
        total_customers_visited: totalUsersVisited,
        total_entity_onboarded: totalEntityOnboarded,
        active_entity: activeEntity,
        deactive_entity: deactiveEntity,
        total_visitors_today: totalVisitorsToday,
        total_bookings: totalBookings,
      },
    });

  } else if (user.role == "referral_partner") {
    const totalEntity = await Entity.countDocuments({
      referredBy: user_id
    });
    const totalApprovedEntity = await Entity.countDocuments({
      referredBy: user_id,
      audit_status: 'approved'
    });
    const totalrejectedEntity = await Entity.countDocuments({
      referredBy: user_id,
      audit_status: 'rejected'
    });

    success(res, 200, "Fetched Dashboard Data for Referral Partner", {
      body: {
        total_resturants: totalEntity,
        total_approved_entity: totalApprovedEntity,
        total_rejected_entity: totalrejectedEntity,
      },
    });

  } else if (user.role == "entity_manager") {
    if (!isValidObjectId(entity_id)) {
      return error(res, 400, 'Invalid Restaurant ID.');
    }
    const totalBookings = await Booking.countDocuments({ entity: entity_id });
    const approvedBookings = await Booking.countDocuments({
      entity: entity_id,
      reservaton_status: 'ACCEPTED'
    });
    const rejectedBookings = await Booking.countDocuments({
      entity: entity_id,
      reservaton_status: 'REJECTED'
    });

    success(res, 200, "Fetched Dashboard Data for Entity Manager", {
      body: {
        total_bookings: totalBookings,
        total_approved_bookings: approvedBookings,
        total_rejected_reseravtions: rejectedBookings,
      },
    });
  }
});
