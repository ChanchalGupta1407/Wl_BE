const User = require('../models/user');
const Booking = require('../models/booking');
const Entity = require('../models/entity');
const CreditPoint = require('../models/creditpoint');
const ActiveSubscription = require('../models/activeSubscription');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const mongoose = require('mongoose'); // Added this line

/**
 * @description Retrieves dashboard-specific data based on the authenticated user's role.
 * Provides different metrics for administrators, referral partners, and entity managers.
 * @route GET /api/dashboard
 * @param {object} req - The request object containing user information (user_id, role, restautant_id) from the authenticated session.
 * @param {object} res - The response object.
 */
exports.getEntityManagerDashboardData = asyncErrorHandler(async (req, res) => {
  const { entity_id } = req.user;

  const [totalBookings, totalApprovedBookings, totalRejectedReservations, cancelledBookings, monthlyRevenueResult, salesOverTimeResult] = await Promise.all([
    Booking.countDocuments({ entity_id: entity_id }),
    Booking.countDocuments({ entity_id: entity_id, booking_status: 'ACCEPTED' }),
    Booking.countDocuments({ entity_id: entity_id, booking_status: 'REJECTED' }),
    Booking.countDocuments({ entity_id: entity_id, booking_status: 'CANCELLED' }),
    Booking.aggregate([
      {
        $match: {
          entity_id: entity_id,
          booking_status: 'COMPLETED',
          starts_at: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 11, 1)) },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$starts_at' },
            month: { $month: '$starts_at' },
          },
          totalRevenue: { $sum: '$total_price' },
        },
      },
      {
        $sort: { '_id.year': 1, '_id.month': 1 },
      },
    ]),
    Booking.aggregate([
      {
        $match: {
          entity_id: entity_id,
          booking_status: 'COMPLETED',
          starts_at: { $gte: new Date(new Date().setDate(new Date().getDate() - 29)) },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$starts_at' },
            month: { $month: '$starts_at' },
            day: { $dayOfMonth: '$starts_at' },
          },
          dailySales: { $sum: '$total_price' },
        },
      },
      {
        $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 },
      },
    ]),
  ]);

  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
  twelveMonthsAgo.setDate(1); // Start from the first day of the month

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

    const foundMonth = monthlyRevenueResult.find(
      (item) => item._id.year === year && item._id.month === month,
    );

    monthlyRevenueLabels.push(`${monthNames[month - 1]} ${year}`);
    monthlyRevenueData.push(foundMonth ? foundMonth.totalRevenue : 0);
    totalRevenue += foundMonth ? foundMonth.totalRevenue : 0;
  }

  // Sales Over Time (last 30 days)
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29); // Go back 29 days to include today

  const salesOverTimeLabels = [];
  const salesOverTimeData = [];

  // Populate all days for the last 30 days, even if no sales
  for (let i = 0; i < 30; i++) {
    const date = new Date(thirtyDaysAgo);
    date.setDate(thirtyDaysAgo.getDate() + i);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();

    const foundDay = salesOverTimeResult.find(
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
  const [
    totalUsersVisited,
    totalEntityOnboarded,
    activeEntity,
    deactiveEntity,
    totalBookings,
    bookingRevenueResult,
    subscriptionRevenueResult,
    expiredCreditRevenueResult
  ] = await Promise.all([
    User.countDocuments({ role: { $ne: 'admin' } }),
    Entity.countDocuments(),
    Entity.countDocuments({ isDeleted: false, }),
    Entity.countDocuments({ isDeleted: true, }),
    Booking.countDocuments(),
    Booking.aggregate([
      {
        $match: { booking_status: { $in: ['COMPLETED', 'CANCELLED'] } }
      },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: [
                { $eq: ['$booking_status', 'COMPLETED'] },
                { $ifNull: ['$total_price', 0] },
                { $subtract: [{ $ifNull: ['$total_price', 0] }, { $ifNull: ['$refund_amount', 0] }] }
              ]
            }
          }
        }
      }
    ]),
    ActiveSubscription.aggregate([
      {
        $match: { status: { $in: ['active', 'cancelled', 'expired', 'past_due', 'pending_cancellation'] } }
      },
      {
        $group: {
          _id: null,
          total: { $sum: { $ifNull: ['$paymentDetails.amount', 0] } }
        }
      }
    ]),
    CreditPoint.aggregate([
      {
        $match: { 
          status: 'EXPIRED',
          source: { $in: ['PURCHASE', 'MANUAL_ADD'] } // Points that were bought with real money
        }
      },
      {
        $lookup: {
          from: 'users', // Looking up the user who owned these expired points
          localField: 'userId',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: '$user' },
      {
        $match: {
          // Assuming Entity Owners are the ones whose expired credits count as "Workspace Provider" revenue
          // If all users' expired credits count as revenue, we can remove this match
          'user.role': { $in: ['entity', 'entity_manager'] } 
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]),
  ]);

  const bookingRevenue = bookingRevenueResult.length > 0 ? bookingRevenueResult[0].total : 0;
  const subscriptionRevenue = subscriptionRevenueResult.length > 0 ? subscriptionRevenueResult[0].total : 0;
  const expiredCreditRevenue = expiredCreditRevenueResult.length > 0 ? expiredCreditRevenueResult[0].total : 0;
  
  const totalRevenue = bookingRevenue + subscriptionRevenue + expiredCreditRevenue;

  success(res, 200, 'Fetched Dashboard data for admin', {
    body: {
      total_customers_visited: totalUsersVisited,
      total_entity_onboarded: totalEntityOnboarded,
      active_entity: activeEntity,
      deactive_entity: deactiveEntity,
      total_revenue: totalRevenue,
      total_bookings: totalBookings,
    },
  });
});

exports.getReferralPartnerDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id } = req.user;

  const [totalEntity, totalApprovedEntity, totalrejectedEntity, user, creditPointsResult] = await Promise.all([
    Entity.countDocuments({ referredBy: user_id }),
    Entity.countDocuments({ referredBy: user_id, audit_status: 'Approved' }),
    Entity.countDocuments({ referredBy: user_id, audit_status: 'Rejected' }),
    User.findById(user_id).select('referral_code'), // Only select referral_code
    CreditPoint.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(user_id), status: 'ACTIVE', expiryDate: { $gt: new Date() } } },
      { $group: { _id: null, totalAvailablePoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } } },
    ]),
  ]);

  const totalCreditPoints = creditPointsResult.length > 0 ? creditPointsResult[0].totalAvailablePoints : 0;

  success(res, 200, 'Fetched Dashboard Data for Referral Partner', {
    body: {
      total_entities: totalEntity,
      total_approved_entities: totalApprovedEntity,
      total_rejected_entities: totalrejectedEntity,
      creditPoints: totalCreditPoints, // Now calculated from CreditPoint model
      referral_code: user ? user.referral_code : null,
    },
  });
});

exports.getProfessionalDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id } = req.user;

  const [totalBookings, upcomingBookings, completedBookings, cancelledBookings, creditPointsResult, totalSpentResult] = await Promise.all([
    Booking.countDocuments({
      user_id,
      booking_status: { $ne: 'REJECTED' } // Exclude rejected bookings to match frontend list
    }),
    Booking.countDocuments({
      user_id,
      starts_at: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      booking_status: { $nin: ['CANCELLED', 'COMPLETED'] }
    }),
    Booking.countDocuments({
      user_id,
      ends_at: { $lt: new Date() },
      booking_status: 'COMPLETED',
    }),
    Booking.countDocuments({
      user_id,
      booking_status: 'CANCELLED',
    }),
    CreditPoint.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(user_id), status: 'ACTIVE', expiryDate: { $gt: new Date() } } },
      { $group: { _id: null, totalAvailablePoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } } },
    ]),
    Booking.aggregate([
      { $match: { user_id, booking_status: 'COMPLETED' } },
      { $group: { _id: null, totalAmount: { $sum: '$total_price' } } },
    ]),
  ]);

  const totalCreditPoints = creditPointsResult.length > 0 ? creditPointsResult[0].totalAvailablePoints : 0;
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
