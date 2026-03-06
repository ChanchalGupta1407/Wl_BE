const asyncHandler = require('../utils/asyncErrorHandler');
const PaymentTransaction = require('../models/paymentTransaction');
const WalletTransaction = require('../models/walletTransaction');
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
    } = req.query;

    const filter = {};

    if (status) {
        filter.status = status;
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

    res.status(200).json({
        success: true,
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

    res.status(200).json({
        success: true,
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

    logger.info(`[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Details: Issuing manual refund for transaction ${transactionId}`);

    const transaction = await PaymentTransaction.findById(transactionId);
    if (!transaction) {
        logger.error(`[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: Transaction not found`);
        return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    if (transaction.status === 'refunded') {
        return res.status(400).json({ success: false, message: 'Transaction has already been refunded' });
    }

    if (!transaction.paymentId || transaction.paymentId === 'CREDIT_ONLY') {
        return res.status(400).json({ success: false, message: 'No Razorpay payment to refund (credit-only transaction)' });
    }

    // Verify payment status on Razorpay
    let payment;
    try {
        payment = await razorpayService.fetchPayment(transaction.paymentId);
    } catch (fetchErr) {
        return res.status(400).json({
            success: false,
            message: `Could not fetch payment from Razorpay: ${fetchErr.message}`,
        });
    }

    if (payment.status !== 'captured') {
        return res.status(400).json({
            success: false,
            message: `Payment status is '${payment.status}', not 'captured'. Cannot refund.`,
        });
    }

    // Issue refund
    const refundAmount = transaction.finalAmount || transaction.amount;
    const refund = await razorpayService.createRefund(
        transaction.paymentId,
        refundAmount,
        { reason: reason || `Admin manual refund by ${req.user.name || req.user.user_id}` }
    );

    // Update transaction
    transaction.status = 'refunded';
    transaction.refundId = refund.id;
    transaction.refundAmount = refundAmount;
    await transaction.save();

    logger.info('[AdminRefund] Refund issued for transaction %s by admin %s. Refund ID: %s', transactionId, req.user.user_id, refund.id);

    logger.info(`[TRANSACTION] [${new Date().toISOString()}] Action: issueManualRefund | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Refund of ₹${refundAmount} issued successfully`);

    res.status(200).json({
        success: true,
        message: `Refund of ₹${refundAmount} issued successfully`,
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
    const [paymentStats, walletStats] = await Promise.all([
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

    res.status(200).json({
        success: true,
        data: {
            payments: formatStats(paymentStats),
            wallet: formatStats(walletStats),
        },
    });
});

module.exports = {
    getAllPaymentTransactions,
    getAllWalletTransactions,
    issueManualRefund,
    getTransactionStats,
};
