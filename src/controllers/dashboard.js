const User = require('../models/user');
const Booking = require('../models/booking');
const Entity = require('../models/entity');
const CreditPoint = require('../models/creditpoint');
const ActiveSubscription = require('../models/activeSubscription');
const SupportTicket = require('../models/supportTicket');
const FoodOrder = require('../models/FoodOrder');
const EventRegistration = require('../models/eventRegistration');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const mongoose = require('mongoose');
const { dashboardCache, getOrSetCache } = require('../utils/cache');
const logger = require('../utils/logger');
const WalletTransaction = require('../models/walletTransaction');

/**
 * @description Retrieves dashboard-specific data based on the authenticated user's role.
 * Provides different metrics for administrators, referral partners, and entity managers.
 * @route GET /api/dashboard
 * @param {object} req - The request object containing user information (user_id, role, restautant_id) from the authenticated session.
 * @param {object} res - The response object.
 */
exports.getEntityManagerDashboardData = asyncErrorHandler(async (req, res) => {
  const { entity_id } = req.user;

  const CACHE_KEY = `entity_dashboard_${entity_id}`;

  const responseData = await getOrSetCache(dashboardCache, CACHE_KEY, 900, async () => {
    const entityIdObj = mongoose.Types.ObjectId.isValid(entity_id)
      ? new mongoose.Types.ObjectId(entity_id)
      : entity_id;

    // Fetch entity creation date to clamp the revenue graph start
    const entityDoc = await Entity.findById(entityIdObj).select('createdAt').lean();
    const entityCreatedAt = entityDoc?.createdAt ? new Date(entityDoc.createdAt) : null;

    // Determine the earliest month to show: max(entity creation month, 12 months ago)
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
    twelveMonthsAgo.setDate(1);
    twelveMonthsAgo.setHours(0, 0, 0, 0);

    let revenueStartDate;
    if (entityCreatedAt) {
      const entityMonthStart = new Date(
        entityCreatedAt.getFullYear(),
        entityCreatedAt.getMonth(),
        1,
      );
      revenueStartDate =
        entityMonthStart > twelveMonthsAgo ? entityMonthStart : twelveMonthsAgo;
    } else {
      revenueStartDate = twelveMonthsAgo;
    }

    const [
      bookingStatsResult,
      monthlyRevenueResult,
      salesOverTimeResult,
      heatmapResult,
      customerRetentionResult,
    ] = await Promise.all([
      // Combined Stats
      Booking.aggregate([
        { $match: { entity_id: entityIdObj } },
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$booking_status', count: { $sum: 1 } } }],
          },
        },
      ]),

      // Monthly Revenue (clamped to entity creation month)
      Booking.aggregate([
        {
          $match: {
            entity_id: entityIdObj,
            booking_status: 'COMPLETED',
            starts_at: { $gte: revenueStartDate },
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

      // Sales Over Time
      Booking.aggregate([
        {
          $match: {
            entity_id: entityIdObj,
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

      // Peak Heatmap
      Booking.aggregate([
        { $match: { entity_id: entityIdObj, booking_status: 'COMPLETED' } },
        {
          $group: {
            _id: { dayOfWeek: { $dayOfWeek: '$starts_at' }, hourOfDay: { $hour: '$starts_at' } },
            count: { $sum: 1 },
          },
        },
      ]),

      // Customer Retention
      Booking.aggregate([
        { $match: { entity_id: entityIdObj, booking_status: 'COMPLETED' } },
        { $group: { _id: '$user_id', bookingsCount: { $sum: 1 } } },
        {
          $facet: {
            totalCustomers: [{ $count: 'count' }],
            repeatCustomers: [{ $match: { bookingsCount: { $gt: 1 } } }, { $count: 'count' }],
          },
        },
      ]),
    ]);

    // Extract counts
    let totalBookings = 0;
    let totalApprovedBookings = 0;
    let cancelledBookings = 0;

    if (bookingStatsResult.length > 0) {
      totalBookings = bookingStatsResult[0].total?.[0]?.count || 0;
      const byStatus = bookingStatsResult[0].byStatus || [];
      byStatus.forEach((s) => {
        if (s._id === 'ACCEPTED') totalApprovedBookings = s.count;
        else if (s._id === 'CANCELLED') cancelledBookings = s.count;
      });
    }

    // Format Heatmap
    const peakHeatmap = heatmapResult.map((item) => ({
      dayOfWeek: item._id.dayOfWeek,
      hourOfDay: item._id.hourOfDay,
      count: item.count,
    }));

    // Format Retention
    const totalCompletedCustomers = customerRetentionResult[0]?.totalCustomers?.[0]?.count || 0;
    const repeatCustomers = customerRetentionResult[0]?.repeatCustomers?.[0]?.count || 0;
    const retentionRate =
      totalCompletedCustomers > 0
        ? ((repeatCustomers / totalCompletedCustomers) * 100).toFixed(2)
        : 0;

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

    // Calculate how many months to display (from revenueStartDate up to and including current month)
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthsToShow =
      (currentMonthStart.getFullYear() - revenueStartDate.getFullYear()) * 12 +
      (currentMonthStart.getMonth() - revenueStartDate.getMonth()) +
      1;

    // Populate months from entity creation (or 12-month cap) up to current month
    for (let i = 0; i < monthsToShow; i++) {
      const date = new Date(revenueStartDate);
      date.setMonth(revenueStartDate.getMonth() + i);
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

    return {
      body: {
        total_bookings: totalBookings,
        total_approved_bookings: totalApprovedBookings,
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
          labels: ['Category A', 'Category B', 'Category C'],
          data: [100, 200, 150],
        },
        peak_heatmap: peakHeatmap,
        customer_retention_rate: parseFloat(retentionRate),
        repeat_customers: repeatCustomers,
        total_completed_customers: totalCompletedCustomers,
      },
    };
  });

  success(res, 200, 'Fetched Dashboard Data for Entity Manager', responseData);
});

exports.getAdminDashboardData = asyncErrorHandler(async (req, res) => {
  const forceRefresh = req.query.forceRefresh === 'true';
  const CACHE_KEY = 'admin_dashboard';

  if (forceRefresh) {
    dashboardCache.del(CACHE_KEY);
    logger.info(`[DASHBOARD] Force refresh requested for ${CACHE_KEY}`);
  }

  const responseData = await getOrSetCache(dashboardCache, CACHE_KEY, 900, async () => {
    logger.info(`[DASHBOARD] Fetching fresh admin dashboard data`);
    const now = new Date();

    const [
      // Consolidated aggregations
      userStatsResult,
      entityStatsResult,
      bookingStatsResult,
      supportTicketStatsResult,
      foodOrderStatsResult,
      // Revenue aggregations
      bookingRevenueResult,
      subscriptionRevenueResult,
      expiredCreditRevenueResult,
      eventRevenueResult,
      // Complex aggregations
      recentBookings,
      topWorkspacesResult,
      avgDurationResult,
      activeSubscriptionsResult,
      churnedSubscriptionsResult,
      gmvTrendResult,
      qrRevenueResult,
      entityOnboardingRevenueResult,
    ] = await Promise.all([
      // User stats
      User.aggregate([
        { $match: { role: { $ne: 'admin' } } },
        {
          $facet: {
            byRole: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
            newToday: [
              { $match: { createdAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } },
              { $count: 'count' },
            ],
            deleted: [{ $match: { isDeleted: true } }, { $count: 'count' }],
          },
        },
      ]),

      // Entity stats
      Entity.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [
              {
                $group: {
                  _id: { isDeleted: '$isDeleted', audit_status: '$audit_status' },
                  count: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]),

      // Booking stats
      Booking.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [{ $group: { _id: '$booking_status', count: { $sum: 1 } } }],
            ongoing: [
              {
                $match: {
                  booking_status: 'CONFIRMED',
                  starts_at: { $lte: now },
                  ends_at: { $gte: now },
                },
              },
              { $count: 'count' },
            ],
          },
        },
      ]),

      // Support ticket stats
      SupportTicket.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),

      // Food order stats
      FoodOrder.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            byStatus: [
              { $match: { status: { $in: ['PREPARING', 'READY'] } } },
              { $group: { _id: '$status', count: { $sum: 1 } } },
            ],
          },
        },
      ]),

      // Booking revenue (excludes non-cash bookings, keeps legacy null status)
      Booking.aggregate([
        {
          $match: {
            booking_status: { $in: ['COMPLETED', 'CANCELLED'] },
            payment_status: {
              $nin: ['paid_with_credits', 'waiver_by_promo', 'waiver_by_subscription'],
            },
          },
        },
        {
          $group: {
            _id: null,
            total: {
              $sum: {
                $cond: [
                  { $eq: ['$booking_status', 'COMPLETED'] },
                  { $ifNull: ['$total_price', 0] },
                  {
                    $subtract: [
                      { $ifNull: ['$total_price', 0] },
                      { $ifNull: ['$refund_amount', 0] },
                    ],
                  },
                ],
              },
            },
          },
        },
      ]),

      // Subscription revenue (using paymentDetails.amount as paymentHistory is currently empty)
      ActiveSubscription.aggregate([
        { $match: { status: { $in: ['active', 'cancelled', 'expired', 'pending_cancellation'] } } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$paymentDetails.amount', 0] } } } },
      ]),

      // Expired credits (unredeemed points that expired — not cash revenue, shown separately)
      CreditPoint.aggregate([
        { $match: { status: 'EXPIRED' } },
        {
          $group: {
            _id: null,
            total: {
              $sum: { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
            },
          },
        },
      ]),

      // Event registration revenue (paid ticket sales)
      EventRegistration.aggregate([
        { $match: { paymentStatus: 'Paid', joinedStatus: 'Confirmed' } },
        { $group: { _id: null, total: { $sum: { $ifNull: ['$paidAmount', 0] } } } },
      ]),

      // Recent bookings
      Booking.find()
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('entity_id', 'name')
        .populate('user_id', 'name email')
        .lean(),

      // Top workspaces
      Booking.aggregate([
        { $match: { booking_status: { $in: ['COMPLETED', 'CONFIRMED'] } } },
        { $group: { _id: '$entity_id', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
        { $lookup: { from: 'entities', localField: '_id', foreignField: '_id', as: 'entity' } },
        { $unwind: '$entity' },
        { $project: { name: '$entity.name', count: 1 } },
      ]),

      // Average booking duration
      Booking.aggregate([
        { $match: { booking_status: 'COMPLETED' } },
        { $group: { _id: null, avgDuration: { $avg: { $subtract: ['$ends_at', '$starts_at'] } } } },
      ]),

      // Active subscriptions breakdown
      ActiveSubscription.aggregate([
        { $match: { status: 'active' } },
        { $group: { _id: '$subscriberType', count: { $sum: 1 } } },
      ]),

      // Subscription Churn (last 30 days)
      ActiveSubscription.aggregate([
        {
          $match: {
            status: { $in: ['cancelled', 'expired', 'past_due'] },
            updatedAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
          },
        },
        { $count: 'count' },
      ]),

      // GMV Trend (last 6 months booking revenue)
      Booking.aggregate([
        {
          $match: {
            booking_status: { $in: ['COMPLETED', 'CONFIRMED'] },
            createdAt: { $gte: new Date(now.getFullYear(), now.getMonth() - 5, 1) },
          },
        },
        {
          $group: {
            _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
            totalGMV: { $sum: '$total_price' },
          },
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),

      // QR Revenue (WalletTransaction type 'purchase')
      WalletTransaction.aggregate([
        { $match: { type: 'purchase', status: 'completed' } },
        { $group: { _id: null, totalPaise: { $sum: '$amount' } } },
      ]),

      // Entity Onboarding Revenue
      Entity.aggregate([
        { $match: { 'onboardingPayment.status': 'completed' } },
        { $group: { _id: null, total: { $sum: '$onboardingPayment.amount' } } },
      ]),
    ]);

    // ── Extract user stats from facet result ──
    const userStats = userStatsResult[0];
    const userRoleCounts = {};
    (userStats.byRole || []).forEach((r) => {
      userRoleCounts[r._id] = r.count;
    });
    const totalUsersVisited = Object.values(userRoleCounts).reduce((a, b) => a + b, 0);
    const totalProfessional = userRoleCounts['professional'] || 0;
    const totalEntityManager = userRoleCounts['entity_manager'] || 0;
    const totalOrganisation = userRoleCounts['organisation'] || 0;
    const newUsersToday = userStats.newToday?.[0]?.count || 0;
    const deletedUsersCount = userStats.deleted?.[0]?.count || 0;

    // ── Extract entity stats from facet result ──
    const entityStats = entityStatsResult[0];
    const totalEntityOnboarded = entityStats.total?.[0]?.count || 0;
    let activeEntity = 0;
    let deactiveEntity = 0;
    let pendingAuditEntities = 0;
    let rejectedAuditEntities = 0;
    (entityStats.byStatus || []).forEach((s) => {
      if (!s._id.isDeleted) {
        activeEntity += s.count;
        if (s._id.audit_status === 'Pending') pendingAuditEntities += s.count;
        if (s._id.audit_status === 'Rejected') rejectedAuditEntities += s.count;
      } else {
        deactiveEntity += s.count;
      }
    });

    // ── Extract booking stats from facet result ──
    const bookingStats = bookingStatsResult[0];
    const totalBookings = bookingStats.total?.[0]?.count || 0;
    const bookingStatusCounts = {};
    (bookingStats.byStatus || []).forEach((s) => {
      bookingStatusCounts[s._id] = s.count;
    });
    const confirmedBookings = bookingStatusCounts['CONFIRMED'] || 0;
    const completedBookings = bookingStatusCounts['COMPLETED'] || 0;
    const cancelledBookings = bookingStatusCounts['CANCELLED'] || 0;
    const ongoingBookings = bookingStats.ongoing?.[0]?.count || 0;

    // ── Extract support ticket stats ──
    const ticketCounts = {};
    (supportTicketStatsResult || []).forEach((s) => {
      ticketCounts[s._id] = s.count;
    });

    // ── Extract food order stats ──
    const foodStats = foodOrderStatsResult[0];
    const totalFoodOrders = foodStats.total?.[0]?.count || 0;
    const foodStatusCounts = {};
    (foodStats.byStatus || []).forEach((s) => {
      foodStatusCounts[s._id] = s.count;
    });

    // ── Revenue ──
    const bookingRevenue = bookingRevenueResult.length > 0 ? bookingRevenueResult[0].total : 0;
    const subscriptionRevenue =
      subscriptionRevenueResult.length > 0 ? subscriptionRevenueResult[0].total : 0;
    const qrRevenue = qrRevenueResult.length > 0 ? qrRevenueResult[0].totalPaise / 100 : 0;
    const expiredCreditsReleased =
      expiredCreditRevenueResult.length > 0 ? expiredCreditRevenueResult[0].total : 0;
    const eventRevenue = eventRevenueResult.length > 0 ? eventRevenueResult[0].total : 0;
    const onboardingRevenue =
      entityOnboardingRevenueResult.length > 0 ? entityOnboardingRevenueResult[0].total : 0;
    const avgDurationMs = avgDurationResult.length > 0 ? avgDurationResult[0].avgDuration : 0;
    const avgDurationHours = Math.round((avgDurationMs / (1000 * 60 * 60)) * 10) / 10;
    // Total revenue = actual cash collected (bookings + subscriptions + QR + events + onboarding). Expired credits shown separately.
    const totalRevenue = bookingRevenue + subscriptionRevenue + qrRevenue + eventRevenue + onboardingRevenue;

    // ── Active subscriptions breakdown ──
    const totalActiveSubscriptions = activeSubscriptionsResult.reduce(
      (acc, curr) => acc + curr.count,
      0,
    );
    const activeSubscriptionsBreakdown = {
      professional: activeSubscriptionsResult.find((s) => s._id === 'User')?.count || 0,
      entity: activeSubscriptionsResult.find((s) => s._id === 'Entity')?.count || 0,
      organisation: activeSubscriptionsResult.find((s) => s._id === 'Organisation')?.count || 0,
    };

    const resultData = {
      total_customers_visited: totalUsersVisited,
      total_professional: totalProfessional,
      total_entity_manager: totalEntityManager,
      total_organisation: totalOrganisation,
      total_entity_onboarded: totalEntityOnboarded,
      active_entity: activeEntity,
      deactive_entity: deactiveEntity,
      total_revenue: totalRevenue,
      booking_revenue: bookingRevenue,
      subscription_revenue: subscriptionRevenue,
      qr_revenue: qrRevenue,
      event_revenue: eventRevenue,
      onboarding_revenue: onboardingRevenue,
      expired_credits_released: expiredCreditsReleased,

      total_bookings: totalBookings,
      confirmed_bookings: confirmedBookings,
      completed_bookings: completedBookings,
      cancelled_bookings: cancelledBookings,
      pending_audit_entities: pendingAuditEntities,
      rejected_audit_entities: rejectedAuditEntities,
      top_workspaces: topWorkspacesResult,
      avg_booking_duration: avgDurationHours,
      open_support_tickets: ticketCounts['OPEN'] || 0,
      in_progress_support_tickets: ticketCounts['IN_PROGRESS'] || 0,
      resolved_support_tickets: ticketCounts['RESOLVED'] || 0,
      closed_support_tickets: ticketCounts['CLOSED'] || 0,
      ongoing_bookings: ongoingBookings,
      total_active_subscriptions: totalActiveSubscriptions,
      active_subscriptions_breakdown: activeSubscriptionsBreakdown,
      total_food_orders: totalFoodOrders,
      preparing_food_orders: foodStatusCounts['PREPARING'] || 0,
      ready_food_orders: foodStatusCounts['READY'] || 0,
      new_users_today: newUsersToday,
      deleted_users_count: deletedUsersCount,
      recent_bookings: recentBookings,
    };

    // ── Injecting New Analytics ──
    const recentChurns =
      churnedSubscriptionsResult.length > 0 ? churnedSubscriptionsResult[0].count : 0;
    const churnRate =
      totalActiveSubscriptions > 0
        ? ((recentChurns / (totalActiveSubscriptions + recentChurns)) * 100).toFixed(2)
        : 0;

    const gmvTrend = gmvTrendResult.map((item) => ({
      label: `${item._id.year}-${item._id.month.toString().padStart(2, '0')}`,
      value: item.totalGMV,
    }));

    resultData.subscription_churn_rate = parseFloat(churnRate);
    resultData.recent_churns = recentChurns;
    resultData.gmv_trend = gmvTrend;

    return resultData;
  });

  success(res, 200, 'Fetched Dashboard data for admin', { body: responseData });
});

exports.getReferralPartnerDashboardData = asyncErrorHandler(async (req, res) => {
  const { user_id } = req.user;

  const [totalEntity, totalApprovedEntity, totalrejectedEntity, user, creditPointsResult] =
    await Promise.all([
      Entity.countDocuments({ referredBy: user_id }),
      Entity.countDocuments({ referredBy: user_id, audit_status: 'Approved' }),
      Entity.countDocuments({ referredBy: user_id, audit_status: 'Rejected' }),
      User.findById(user_id).select('referral_code'), // Only select referral_code
      CreditPoint.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(user_id),
            status: 'ACTIVE',
            expiryDate: { $gt: new Date() },
          },
        },
        {
          $group: {
            _id: null,
            totalAvailablePoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } },
          },
        },
      ]),
    ]);

  const totalCreditPoints =
    creditPointsResult.length > 0 ? creditPointsResult[0].totalAvailablePoints : 0;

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

  const now = new Date();
  const userIdObj = mongoose.Types.ObjectId.isValid(user_id)
    ? new mongoose.Types.ObjectId(user_id)
    : user_id;

  const [bookingStatsResult, creditPointsResult, totalSpentResult, favoriteWorkspaceResult] =
    await Promise.all([
      Booking.aggregate([
        { $match: { user_id: userIdObj } },
        {
          $facet: {
            total: [{ $match: { booking_status: { $ne: 'REJECTED' } } }, { $count: 'count' }],
            upcoming: [
              {
                $match: {
                  starts_at: {
                    $gte: (() => {
                      const startOfToday = new Date(now);
                      startOfToday.setHours(0, 0, 0, 0);
                      return startOfToday;
                    })(),
                  },
                  booking_status: { $nin: ['CANCELLED', 'COMPLETED'] },
                },
              },
              { $count: 'count' },
            ],
            completed: [{ $match: { booking_status: 'COMPLETED' } }, { $count: 'count' }],
            cancelled: [{ $match: { booking_status: 'CANCELLED' } }, { $count: 'count' }],
          },
        },
      ]),
      CreditPoint.aggregate([
        { $match: { userId: userIdObj, status: 'ACTIVE', expiryDate: { $gt: new Date() } } },
        {
          $group: {
            _id: null,
            totalAvailablePoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } },
          },
        },
      ]),
      Booking.aggregate([
        { $match: { user_id: userIdObj, booking_status: { $in: ['COMPLETED', 'CONFIRMED'] } } },
        { $group: { _id: null, totalAmount: { $sum: '$total_price' } } },
      ]),
      Booking.aggregate([
        { $match: { user_id: userIdObj, booking_status: 'COMPLETED' } },
        { $group: { _id: '$entity_id', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 1 },
        { $lookup: { from: 'entities', localField: '_id', foreignField: '_id', as: 'entity' } },
        { $unwind: '$entity' },
        { $project: { name: '$entity.name', count: 1 } },
      ]),
    ]);

  const totalBookings = bookingStatsResult[0]?.total?.[0]?.count || 0;
  const upcomingBookings = bookingStatsResult[0]?.upcoming?.[0]?.count || 0;
  const completedBookings = bookingStatsResult[0]?.completed?.[0]?.count || 0;
  const cancelledBookings = bookingStatsResult[0]?.cancelled?.[0]?.count || 0;

  const totalCreditPoints =
    creditPointsResult.length > 0 ? creditPointsResult[0].totalAvailablePoints : 0;
  const totalSpent = totalSpentResult.length > 0 ? totalSpentResult[0].totalAmount : 0;
  const favoriteWorkspace =
    favoriteWorkspaceResult.length > 0 ? favoriteWorkspaceResult[0].name : null;

  success(res, 200, 'Fetched Dashboard Data for Professional', {
    body: {
      total_bookings: totalBookings,
      upcoming_bookings: upcomingBookings,
      completed_bookings: completedBookings,
      cancelled_bookings: cancelledBookings,
      total_credit_points: totalCreditPoints,
      total_spent: totalSpent,
      favorite_workspace: favoriteWorkspace,
    },
  });
});
