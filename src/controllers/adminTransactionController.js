const asyncHandler = require('../utils/asyncErrorHandler');
const PaymentTransaction = require('../models/paymentTransaction');
const WalletTransaction = require('../models/walletTransaction');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const razorpayService = require('../services/razorpayService');
const { success, error } = require('../utils/responseHandler');
const logger = require('../utils/logger');

/**
 * Get all payment transactions (Razorpay) with pagination and filters
 * GET /admin/transactions/payments
 */
const getAllPaymentTransactions = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    status,
    userId,
    startDate,
    endDate,
    search, // Search by orderId or paymentId
    sortBy = 'createdAt',
    sortOrder = 'desc',
    type,
  } = req.query;

  const filter = {};

  if (status) {
    filter.status = status;
  }
  if (type) {
    filter.type = type;
  }
  if (userId) {
    filter.user = userId;
  }
  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (search) {
    filter.$or = [
      { orderId: { $regex: search, $options: 'i' } },
      { paymentId: { $regex: search, $options: 'i' } },
    ];
  }

  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [transactions, total] = await Promise.all([
    PaymentTransaction.find(filter)
      .populate('user', 'name email contact_no')
      .populate('bookingId', 'booking_status starts_at ends_at entity_id')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    PaymentTransaction.countDocuments(filter),
  ]);

  success(res, 200, 'Success', {
    data: transactions,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit)),
    },
  });
});

/**
 * Get all wallet transactions with pagination and filters
 * GET /admin/transactions/wallet
 */
const getAllWalletTransactions = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    status,
    type,
    entityId,
    startDate,
    endDate,
    search,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = req.query;

  const filter = {};

  if (status) filter.status = status;
  if (type) filter.type = type;
  if (entityId) filter.entityId = entityId;

  if (search) {
    filter.$or = [
      { orderId: { $regex: search, $options: 'i' } },
      { paymentId: { $regex: search, $options: 'i' } },
    ];
  }

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) filter.createdAt.$gte = new Date(startDate);
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };
  const skip = (parseInt(page) - 1) * parseInt(limit);

  const [transactions, total] = await Promise.all([
    WalletTransaction.find(filter)
      .populate('professionalId', 'name email contact_no')
      .populate('entityId', 'name business_name')
      .sort(sort)
      .skip(skip)
      .limit(parseInt(limit))
      .lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  success(res, 200, 'Success', {
    data: transactions,
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages: Math.ceil(total / parseInt(limit)),
    },
  });
});

/**
 * Issue a manual refund for a payment transaction
 * POST /admin/transactions/payments/:transactionId/refund
 */
const issueManualRefund = asyncHandler(async (req, res, next) => {
  const { transactionId } = req.params;
  const { reason } = req.body;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Details: Issuing manual refund for transaction ${transactionId}`,
  );

  const transaction = await PaymentTransaction.findById(transactionId);
  if (!transaction) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: Transaction not found`,
    );
    return error(res, 404, 'Transaction not found');
  }

  if (transaction.status === 'refunded') {
    return res
      .status(400)
      .json({ success: false, message: 'Transaction has already been refunded' });
  }

  if (!transaction.paymentId || transaction.paymentId === 'CREDIT_ONLY') {
    return res
      .status(400)
      .json({ success: false, message: 'No Razorpay payment to refund (credit-only transaction)' });
  }

  // Verify payment status on Razorpay
  let payment;
  try {
    payment = await razorpayService.fetchPayment(transaction.paymentId);
  } catch (fetchErr) {
    return error(res, 400, `Could not fetch payment from Razorpay: ${fetchErr.message}`);
  }

  if (payment.status !== 'captured') {
    return error(res, 400, `Payment status is '${payment.status}'. Cannot refund.`);
  }

  // Issue refund
  const refundAmount = transaction.finalAmount || transaction.amount;
  const refund = await razorpayService.createRefund(transaction.paymentId, refundAmount, {
    reason: reason || `Admin manual refund by ${req.user.name || req.user.user_id}`,
  });

  // Update transaction
  transaction.status = 'refunded';
  transaction.refundId = refund.id;
  transaction.refundAmount = refundAmount;
  await transaction.save();

  logger.info(
    '[AdminRefund] Refund issued for transaction %s by admin %s. Refund ID: %s',
    transactionId,
    req.user.user_id,
    refund.id,
  );

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Refund of ₹${refundAmount} issued successfully`,
  );

  success(res, 200, `Refund of ₹${refundAmount} issued successfully`, {
    data: {
      transactionId: transaction._id,
      refundId: refund.id,
      refundAmount,
    },
  });
});

/**
 * Get transaction stats summary for admin dashboard
 * GET /admin/transactions/stats
 */
const getTransactionStats = asyncHandler(async (req, res) => {
  const [paymentStats, walletStats, cashoutStats] = await Promise.all([
    PaymentTransaction.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$finalAmount' },
        },
      },
    ]),
    WalletTransaction.aggregate([
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                // Refund clawbacks are debits. Bucket them separately or they would be
                // summed as incoming money alongside real completed transactions.
                { case: { $eq: ['$type', 'reversal'] }, then: 'reversal' },
                {
                  case: {
                    $and: [
                      { $eq: ['$type', 'cashout-request'] },
                      { $eq: ['$status', 'completed'] },
                    ],
                  },
                  then: 'cashout-complete',
                },
              ],
              default: '$status',
            },
          },
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' },
        },
      },
    ]),
    // Dedicated cashout aggregation — groups cashout-request by status
    // so the frontend gets accurate pending/completed/rejected cashout counts
    WalletTransaction.aggregate([
      { $match: { type: 'cashout-request' } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' },
        },
      },
    ]),
  ]);

  // Format stats
  const formatStats = (stats) => {
    const result = {};
    stats.forEach((s) => {
      result[s._id] = { count: s.count, totalAmount: s.totalAmount };
    });
    return result;
  };

  success(res, 200, 'Success', {
    data: {
      payments: formatStats(paymentStats),
      wallet: formatStats(walletStats),
      cashouts: formatStats(cashoutStats),
    },
  });
});

/**
 * Get aggregate credit summary across all users for the Credits Ledger
 * GET /admin/transactions/credits
 * Query: page, limit, search (name/email), userId, role, sortBy, sortOrder
 */
const getAdminCreditsSummary = asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 20,
    search,
    userId,
    role,
    sortBy = 'totalActiveCredits',
    sortOrder = 'desc',
  } = req.query;

  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const skip = (pageNum - 1) * limitNum;

  // 1. Build user filter for lookup
  const userMatch = {};
  if (userId) userMatch['userInfo._id'] = new (require('mongoose').Types.ObjectId)(userId);
  if (search) {
    userMatch.$or = [
      { 'userInfo.name': { $regex: search, $options: 'i' } },
      { 'userInfo.email': { $regex: search, $options: 'i' } },
    ];
  }
  if (role) userMatch['userInfo.role'] = role;

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  // 2. Aggregate CreditPoints grouped by userId
  const pipeline = [
    // Group by user, computing all credit summaries
    {
      $group: {
        _id: '$userId',
        activeAll: {
          $sum: {
            $cond: [
              { $eq: ['$status', 'ACTIVE'] },
              { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
              0,
            ],
          },
        },
        activeStrict: {
          $sum: {
            $cond: [
              {
                $and: [{ $eq: ['$status', 'ACTIVE'] }, { $gt: ['$expiryDate', now] }],
              },
              { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
              0,
            ],
          },
        },
        expiringCredits: {
          // Active credits expiring within 30 days (not relevant for entity_managers — handled post-lookup)
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ['$status', 'ACTIVE'] },
                  { $lte: ['$expiryDate', thirtyDaysFromNow] },
                  { $gte: ['$expiryDate', now] },
                ],
              },
              { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
              0,
            ],
          },
        },
        expiredStatusOnly: {
          $sum: {
            $cond: [
              { $eq: ['$status', 'EXPIRED'] },
              { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
              0,
            ],
          },
        },
        expiredStrict: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $eq: ['$status', 'EXPIRED'] },
                  {
                    $and: [{ $eq: ['$status', 'ACTIVE'] }, { $lte: ['$expiryDate', now] }],
                  },
                ],
              },
              { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
              0,
            ],
          },
        },
        totalRedeemedPoints: { $sum: { $ifNull: ['$redeemedPoints', 0] } },
        lastActivity: { $max: '$createdAt' },
        creditCount: { $sum: 1 },
      },
    },
    // Lookup user info
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'userInfo',
      },
    },
    { $unwind: { path: '$userInfo', preserveNullAndEmptyArrays: false } },
    // Apply user-based filters
    ...(Object.keys(userMatch).length ? [{ $match: userMatch }] : []),
    // For entity_manager: zero out expiringCredits since their credits never expire
    // Also use activeAll and expiredStatusOnly for them.
    {
      $addFields: {
        totalActiveCredits: {
          $cond: [{ $eq: ['$userInfo.role', 'entity_manager'] }, '$activeAll', '$activeStrict'],
        },
        expiredCredits: {
          $cond: [
            { $eq: ['$userInfo.role', 'entity_manager'] },
            '$expiredStatusOnly',
            '$expiredStrict',
          ],
        },
        expiringCredits: {
          $cond: [{ $eq: ['$userInfo.role', 'entity_manager'] }, 0, '$expiringCredits'],
        },
      },
    },
    // Shape output
    {
      $project: {
        userId: '$_id',
        userName: '$userInfo.name',
        userEmail: '$userInfo.email',
        userRole: '$userInfo.role',
        totalActiveCredits: 1,
        expiringCredits: 1,
        expiredCredits: 1,
        totalRedeemedPoints: 1,
        lastActivity: 1,
        creditCount: 1,
      },
    },
    // Sort
    { $sort: { [sortBy]: sortOrder === 'asc' ? 1 : -1 } },
  ];

  // Run count and data in parallel
  const [countResult, data] = await Promise.all([
    CreditPoint.aggregate([...pipeline, { $count: 'total' }]),
    CreditPoint.aggregate([...pipeline, { $skip: skip }, { $limit: limitNum }]),
  ]);

  const total = countResult[0]?.total || 0;

  // 3. Platform-wide aggregate stats
  const platformStats = await CreditPoint.aggregate([
    { $match: { status: 'ACTIVE' } },
    {
      $lookup: {
        from: 'users',
        localField: 'userId',
        foreignField: '_id',
        as: 'userInfo',
      },
    },
    { $unwind: { path: '$userInfo', preserveNullAndEmptyArrays: false } },
    {
      $match: {
        $or: [{ 'userInfo.role': 'entity_manager' }, { expiryDate: { $gt: now } }],
      },
    },
    {
      $group: {
        _id: null,
        totalCreditsInCirculation: {
          $sum: { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
        },
        totalUsers: { $addToSet: '$userId' },
      },
    },
    {
      $project: {
        totalCreditsInCirculation: 1,
        uniqueUsersWithCredits: { $size: '$totalUsers' },
      },
    },
  ]);

  success(res, 200, 'Success', {
    data,
    platformStats: platformStats[0] || { totalCreditsInCirculation: 0, uniqueUsersWithCredits: 0 },
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum),
    },
  });
});

/**
 * Get detailed credit history for a specific user (admin view)
 * GET /admin/transactions/credits/:userId
 */
const getAdminUserCreditDetail = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const mongoose = require('mongoose');

  if (!mongoose.isValidObjectId(userId)) {
    return error(res, 400, 'Invalid user ID');
  }

  const userObjectId = new mongoose.Types.ObjectId(userId);
  const now = new Date();

  const user = await User.findById(userId).select('name email role').lean();
  if (!user) {
    return error(res, 404, 'User not found');
  }

  const [history, summary] = await Promise.all([
    CreditPoint.find({ userId: userObjectId })
      .sort({ createdAt: -1 })
      .skip((parseInt(page) - 1) * parseInt(limit))
      .limit(parseInt(limit))
      .lean(),
    CreditPoint.aggregate([
      { $match: { userId: userObjectId } },
      {
        $group: {
          _id: null,
          // Active credits: for entity_manager, ignore expiry; for others, must not be expired
          totalActiveCredits: {
            $sum: {
              $cond: [
                user.role === 'entity_manager'
                  ? { $eq: ['$status', 'ACTIVE'] }
                  : { $and: [{ $eq: ['$status', 'ACTIVE'] }, { $gt: ['$expiryDate', now] }] },
                { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
                0,
              ],
            },
          },
          expiredCredits: {
            $sum: {
              $cond: [
                user.role === 'entity_manager'
                  ? { $eq: ['$status', 'EXPIRED'] }
                  : {
                      $or: [
                        { $eq: ['$status', 'EXPIRED'] },
                        { $and: [{ $eq: ['$status', 'ACTIVE'] }, { $lte: ['$expiryDate', now] }] },
                      ],
                    },
                { $subtract: ['$points', { $ifNull: ['$redeemedPoints', 0] }] },
                0,
              ],
            },
          },
          totalRedeemedPoints: { $sum: { $ifNull: ['$redeemedPoints', 0] } },
          totalEntries: { $sum: 1 },
        },
      },
    ]),
  ]);

  const totalCount = await CreditPoint.countDocuments({ userId: userObjectId });

  // For entity_manager: credits never expire (cron already ensures this)
  // Note: totalActiveCredits above includes all ACTIVE regardless of date — this is intentional
  const creditSummary = summary[0] || {
    totalActiveCredits: 0,
    expiredCredits: 0,
    totalRedeemedPoints: 0,
    totalEntries: 0,
  };

  success(res, 200, 'Success', {
    data: {
      user,
      summary: creditSummary,
      history,
    },
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: totalCount,
      pages: Math.ceil(totalCount / parseInt(limit)),
    },
  });
});

module.exports = {
  getAllPaymentTransactions,
  getAllWalletTransactions,
  issueManualRefund,
  getTransactionStats,
  getAdminCreditsSummary,
  getAdminUserCreditDetail,
};
