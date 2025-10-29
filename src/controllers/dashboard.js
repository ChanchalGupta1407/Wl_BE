const User = require('../models/user');
const Booking = require('../models/booking');
const Entity = require('../models/entity');
const CreditPoint = require('../models/creditpoint');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

/**
 * @description Retrieves dashboard-specific data based on the authenticated user's role.
 * Provides different metrics for administrators, referral partners, and entity managers.
 * @route GET /api/dashboard
 * @param {object} req - The request object containing user information (user_id, role, restautant_id) from the authenticated session.
 * @param {object} res - The response object.
 */
exports.getEntityManagerDashboardData = asyncErrorHandler(async (req, res) => {
  const { entity_id } = req.user;
  const totalBookings = await Booking.countDocuments({ entity_id: entity_id });
  const totalApprovedBookings = await Booking.countDocuments({
    entity_id: entity_id,
    booking_status: 'ACCEPTED',
  });
  const totalRejectedReservations = await Booking.countDocuments({
    entity_id: entity_id,
    booking_status: 'REJECTED',
  });
  const cancelledBookings = await Booking.countDocuments({
    entity_id: entity_id,
    booking_status: 'CANCELLED',
  });

  // Monthly Revenue (last 12 months)
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
  twelveMonthsAgo.setDate(1); // Start from the first day of the month

  const monthlyRevenue = await Booking.aggregate([
    {
      $match: {
        entity_id: entity_id,
        booking_status: 'COMPLETED',
        booking_start_date: { $gte: twelveMonthsAgo },
      },
    },
    {
      $group: {
        _id: {
          year: { $year: '$booking_start_date' },
          month: { $month: '$booking_start_date' },
        },
        totalRevenue: { $sum: '$total_price' },
      },
    },
    {
      $sort: { '_id.year': 1, '_id.month': 1 },
    },
  ]);

  const monthlyRevenueLabels = [];
  const monthlyRevenueData = [];
  let totalRevenue = 0;

  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  // Populate all months for the last 12 months, even if no sales
  for (let i = 0; i < 12; i++) {
    const date = new Date(twelveMonthsAgo);
    date.setMonth(twelveMonthsAgo.getMonth() + i);
    const year = date.getFullYear();
    const month = date.getMonth() + 1; // Month is 0-indexed

    const foundMonth = monthlyRevenue.find(
      (item) => item._id.year === year && item._id.month === month,
    );

    monthlyRevenueLabels.push(`${monthNames[month - 1]} ${year}`);
    monthlyRevenueData.push(foundMonth ? foundMonth.totalRevenue : 0);
    totalRevenue += foundMonth ? foundMonth.totalRevenue : 0;
  }

  // Sales Over Time (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29); // Go back 29 days to include today

  const salesOverTime = await Booking.aggregate([
    {
      $match: {
        entity_id: entity_id,
        booking_status: 'COMPLETED',
        booking_start_date: { $gte: thirtyDaysAgo },
      },
    },
    {
      $group: {
        _id: {
          year: { $year: '$booking_start_date' },
          month: { $month: '$booking_start_date' },
          day: { $dayOfMonth: '$booking_start_date' },
        },
        dailySales: { $sum: '$total_price' },
      },
    },
    {
      $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 },
    },
  ]);

  const salesOverTimeLabels = [];
  const salesOverTimeData = [];

  // Populate all days for the last 30 days, even if no sales
  for (let i = 0; i < 30; i++) {
    const date = new Date(thirtyDaysAgo);
    date.setDate(thirtyDaysAgo.getDate() + i);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();

    const foundDay = salesOverTime.find(
      (item) => item._id.year === year && item._id.month === month && item._id.day === day,
    );

    salesOverTimeLabels.push(
      `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`,
    );
    salesOverTimeData.push(foundDay ? foundDay.dailySales : 0);
  }

  success(res, 200, 'Fetched Dashboard Data for Entity Manager', {
    body: {
      total_bookings: totalBookings,
      total_approved_bookings: totalApprovedBookings,
      total_rejected_reservations: totalRejectedReservations,
      total_cancelled_bookings: cancelledBookings,
      sales_over_time: {
        labels: salesOverTimeLabels,
        data: salesOverTimeData,
      },
      monthly_revenue: {
        labels: monthlyRevenueLabels,
        data: monthlyRevenueData,
        total_revenue: totalRevenue,
      },
      sales_by_category: {
        labels: ['Category A', 'Category B', 'Category C'], // Placeholder
        data: [100, 200, 150], // Placeholder
      },
    },
  });
});

exports.getAdminDashboardData = asyncErrorHandler(async (req, res) => {
  const totalUsersVisited = await User.countDocuments();
  const totalEntityOnboarded = await Entity.countDocuments();
  const activeEntity = await Entity.countDocuments({
    activity_status: 'Active',
  });
  const deactiveEntity = await Entity.countDocuments({
    activity_status: 'Deactive',
  });
  const totalBookings = await Booking.countDocuments();
  const totalVisitorsToday = await User.countDocuments({
    visiting_date: { $gte: new Date().setHours(0, 0, 0, 0) },
  });

  success(res, 200, 'Fetched Dashboard data for admin', {
    body: {
      total_customers_visited: totalUsersVisited,
      total_entity_onboarded: totalEntityOnboarded,
      active_entity: activeEntity,
      deactive_entity: deactiveEntity,
      total_visitors_today: totalVisitorsToday,
      total_bookings: totalBookings,
    },
  });
});

exports.getReferralPartnerDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id } = req.user;

  const totalEntity = await Entity.countDocuments({
    referredBy: user_id,
  });
  const totalApprovedEntity = await Entity.countDocuments({
    referredBy: user_id,
    audit_status: 'approved',
  });
  const totalrejectedEntity = await Entity.countDocuments({
    referredBy: user_id,
    audit_status: 'rejected',
  });

  success(res, 200, 'Fetched Dashboard Data for Referral Partner', {
    body: {
      total_entities: totalEntity,
      total_approved_entities: totalApprovedEntity,
      total_rejected_entities: totalrejectedEntity,
    },
  });
});

exports.getProfessionalDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id } = req.user;

  const totalBookings = await Booking.countDocuments({ user_id });
  const upcomingBookings = await Booking.countDocuments({
    user_id,
    booking_start_date: { $gte: new Date() },
  });
  const completedBookings = await Booking.countDocuments({
    user_id,
    booking_end_date: { $lt: new Date() },
    booking_status: 'COMPLETED',
  });
  const cancelledBookings = await Booking.countDocuments({
    user_id,
    booking_status: 'CANCELLED',
  });

  const creditPointsResult = await CreditPoint.aggregate([
    { $match: { userId: user_id, status: 'ACTIVE' } },
    { $group: { _id: null, totalPoints: { $sum: '$points' } } },
  ]);
  const totalCreditPoints = creditPointsResult.length > 0 ? creditPointsResult[0].totalPoints : 0;

  const totalSpentResult = await Booking.aggregate([
    { $match: { user_id, booking_status: 'COMPLETED' } },
    { $group: { _id: null, totalAmount: { $sum: '$total_price' } } },
  ]);
  const totalSpent = totalSpentResult.length > 0 ? totalSpentResult[0].totalAmount : 0;

  success(res, 200, 'Fetched Dashboard Data for Professional', {
    body: {
      total_bookings: totalBookings,
      upcoming_bookings: upcomingBookings,
      completed_bookings: completedBookings,
      cancelled_bookings: cancelledBookings,
      total_credit_points: totalCreditPoints,
      total_spent: totalSpent,
    },
  });
});
