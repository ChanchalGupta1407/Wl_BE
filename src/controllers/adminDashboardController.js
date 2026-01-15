const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const User = require('../models/user');
const Entity = require('../models/entity');
const PaymentTransaction = require('../models/paymentTransaction');
const ActiveSubscription = require('../models/activeSubscription');

exports.getAdminDashboardData = asyncErrorHandler(async (req, res) => {
  const [
    totalUsers,
    totalEntities,
    newUsersLastMonth,
    newEntitiesLastMonth,
    totalRevenueResult,
    activeSubscriptions,
  ] = await Promise.all([
    User.countDocuments(),
    Entity.countDocuments(),
    User.countDocuments({
      createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 1)) },
    }),
    Entity.countDocuments({
      createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 1)) },
    }),
    PaymentTransaction.aggregate([
      { $match: { status: 'success' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    ActiveSubscription.countDocuments({ status: 'active' }),
  ]);

  const newRegistrationsLastMonth = newUsersLastMonth + newEntitiesLastMonth;
  const totalRevenue = totalRevenueResult.length > 0 ? totalRevenueResult[0].total : 0;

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

exports.getVisitorsByDate = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  }
  if (endDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };
  }

  const visitorsByDate = await Booking.aggregate([
    { $match: matchQuery },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        visitors: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.status(200).json({
    status: 'success',
    message: 'Visitors by date fetched successfully',
    data: visitorsByDate,
  });
});

exports.getEntityGrowth = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  }
  if (endDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };
  }

  const entityGrowth = await Entity.aggregate([
    { $match: matchQuery },
    {
      $group: {
        _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.year': 1, '_id.month': 1 } },
    {
      $project: {
        _id: 0,
        date: {
          $dateToString: {
            format: '%Y-%m',
            date: { $dateFromParts: { year: '$_id.year', month: '$_id.month', day: 1 } },
          },
        },
        entities: '$count',
      },
    },
  ]);

  res.status(200).json({
    status: 'success',
    message: 'Entity growth data fetched successfully',
    data: entityGrowth,
  });
});

exports.getActiveDeactiveEntities = asyncErrorHandler(async (req, res) => {
  const activeEntities = await Entity.countDocuments({ activity_status: 'Active', isDeleted: false });
  const deactiveEntities = await Entity.countDocuments({ activity_status: 'Deactive', isDeleted: false });

  res.status(200).json({
    status: 'success',
    message: 'Active vs Deactive entities fetched successfully',
    data: [
      { name: 'Active', value: activeEntities },
      { name: 'Deactive', value: deactiveEntities },
    ],
  });
});

exports.getBookingsByTime = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  }
  if (endDate) {
    matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };
  }

  const bookingsByTime = await Booking.aggregate([
    { $match: matchQuery },
    {
      $group: {
        _id: { $hour: '$createdAt' },
        bookings: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        time: { $concat: [{ $toString: '$_id' }, ':00'] },
        bookings: 1,
      },
    },
  ]);

  res.status(200).json({
    status: 'success',
    message: 'Bookings by time fetched successfully',
    data: bookingsByTime,
  });
});
