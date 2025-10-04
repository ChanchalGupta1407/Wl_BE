const User = require("../models/user");
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const { checkRole } = require("../utils/validationHelpers");

exports.getVisitorAnalytics = asyncErrorHandler(async (req, res) => {
  const { country, days } = req.query;
  const { user_id, role } = req.user;

  if (!checkRole(role, ["admin"])) {
    return error(
      res,
      403,
      "Access denied. Only administrators can view visitor analytics.",
    );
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
    { $group: { _id: "$role", count: { $sum: 1 } } },
    { $project: { name: "$_id", value: "$count", _id: 0 } },
  ]);

  const roleColors = {
    "Working Professional": "#8884d8",
    "Entity Owner": "#83a6ed",
    "Referral Partner": "#8dd1e1",
    admin: "#ffc658",
    professional: "#a4de6c",
    organisation: "#d0ed57",
    employee: "#ff8042",
  };

  const totalUsers = categoryCounts.reduce((acc, item) => acc + item.value, 0);
  const byCategoryData = categoryCounts.map((item) => ({
    name: item.name.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
    value:
      totalUsers > 0
        ? parseFloat(((item.value / totalUsers) * 100).toFixed(1))
        : 0,
    color: roleColors[item.name] || "#cccccc",
  }));

  // --- Mock Data for Unsupported Charts ---
  // The following data is mocked because the current schema does not support it.
  // - popularActivityData: Requires tracking specific user actions over time.
  // - trendOfActiveUsers: Requires daily snapshots of active users.
  // - mostActiveUsersData: Requires a clear definition and tracking of 'activity' hours.
  // - realTimeUsersData: Requires user location/country data.

  const popularActivityData = [
    { name: "Dec 1", total: 8, extra: 4 },
    { name: "Dec 5", total: 10, extra: 6 },
    { name: "Dec 10", total: 6, extra: 3 },
    { name: "Dec 15", total: 12, extra: 8 },
    { name: "Dec 20", total: 4, extra: 2 },
  ];
  const trendOfActiveUsers = [
    { date: "Dec 13", current: 10, previous: 5 },
    { date: "Dec 14", current: 8, previous: 6 },
    { date: "Dec 15", current: 12, previous: 8 },
    { date: "Dec 16", current: 6, previous: 10 },
    { date: "Dec 17", current: 9, previous: 7 },
  ];
  const mostActiveUsersData = [
    { name: "Ravi", hours: 5 },
    { name: "Pavan", hours: 2 },
    { name: "Mitali", hours: 1 },
  ];
  const realTimeUsersData = [
    { name: "INDIA", value: 60 },
    { name: "AUS", value: 30 },
    { name: "USA", value: 10 },
  ];

  success(res, 200, "Visitor analytics data fetched successfully.", {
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
