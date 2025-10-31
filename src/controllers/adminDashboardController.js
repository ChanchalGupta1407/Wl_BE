const asyncErrorHandler = require('../utils/asyncErrorHandler');
const User = require('../models/User');
const Entity = require('../models/entity');
const PaymentTransaction = require('../models/paymentTransaction');
const ActiveSubscription = require('../models/activeSubscription');

exports.getAdminDashboardData = asyncErrorHandler(async (req, res) => {
  const totalUsers = await User.countDocuments();
  const totalEntities = await Entity.countDocuments();

  const oneMonthAgo = new Date();
  oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

  const newUsersLastMonth = await User.countDocuments({ createdAt: { $gte: oneMonthAgo } });
  const newEntitiesLastMonth = await Entity.countDocuments({ createdAt: { $gte: oneMonthAgo } });
  const newRegistrationsLastMonth = newUsersLastMonth + newEntitiesLastMonth;

  const totalRevenueResult = await PaymentTransaction.aggregate([
    { $match: { status: 'success' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  const totalRevenue = totalRevenueResult.length > 0 ? totalRevenueResult[0].total : 0;

  const activeSubscriptions = await ActiveSubscription.countDocuments({ status: 'active' });

  res.status(200).json({
    status: 'success',
    message: 'Admin Dashboard data fetched successfully',
    data: {
      totalUsers,
      totalEntities,
      newRegistrationsLastMonth,
      totalRevenue,
      activeSubscriptions,
    },
  });
});
