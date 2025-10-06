const g4aService = require('../services/g4aService');
const User = require('../models/user');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { checkRole } = require('../utils/validationHelpers');

exports.getVisitorAnalytics = asyncErrorHandler(async (req, res) => {
  const { country, days } = req.query;
  const { user_id, role } = req.user;

  if (!checkRole(role, ['admin'])) {
    return error(res, 403, 'Access denied. Only administrators can view visitor analytics.');
  }

  let startDate = new Date();
  if (days) {
    startDate.setDate(startDate.getDate() - parseInt(days));
  } else {
    startDate.setDate(startDate.getDate() - 7); // Default to 7 days
  }

  // 1. Total Visitors (New users in the period)
  const totalVisitors = await User.countDocuments({
    createdAt: { $gte: startDate },
  });

  // 2. Active Users (Users with any activity in the period)
  const activeUsersCount = await User.countDocuments({
    updatedAt: { $gte: startDate },
  });

  // 3. By Category (Distribution of user roles)
  const categoryCounts = await User.aggregate([
    { $group: { _id: '$role', count: { $sum: 1 } } },
    { $project: { name: '$_id', value: '$count', _id: 0 } },
  ]);

  const roleColors = {
    'Working Professional': '#8884d8',
    'Entity Owner': '#83a6ed',
    'Referral Partner': '#8dd1e1',
    admin: '#ffc658',
    professional: '#a4de6c',
    organisation: '#d0ed57',
    employee: '#ff8042',
  };

  const totalUsers = categoryCounts.reduce((acc, item) => acc + item.value, 0);
  const byCategoryData = categoryCounts.map((item) => ({
    name: item.name.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
    value: totalUsers > 0 ? parseFloat(((item.value / totalUsers) * 100).toFixed(1)) : 0,
    color: roleColors[item.name] || '#cccccc',
  }));

  const popularActivityData = await g4aService.getGA4EventCounts(startDate, new Date());
  const trendOfActiveUsers = await g4aService.getGA4ActiveUsersTrend(startDate, new Date());
  const mostActiveUsersData = await g4aService.getGA4AcquisitionChannels(startDate, new Date());
  const realTimeUsersData = await g4aService.getGA4UsersByCountry(startDate, new Date());

  success(res, 200, 'Visitor analytics data fetched successfully.', {
    body: {
      activeUsers: activeUsersCount,
      totalVisitors: totalVisitors,
      byCategoryData: byCategoryData,
      popularActivityData: popularActivityData, // Mocked
      trendOfActiveUsers: trendOfActiveUsers, // Mocked
      mostActiveUsersData: mostActiveUsersData, // Mocked
      realTimeUsersData: realTimeUsersData, // Mocked
    },
  });
});
