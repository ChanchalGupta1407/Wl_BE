const asyncHandler = require('../utils/asyncErrorHandler');
const WalletTransaction = require('../models/walletTransaction');
const User = require('../models/user');
const Entity = require('../models/entity');
const PaymentMethod = require('../models/paymentMethod'); // New import
const CreditPoint = require('../models/creditpoint'); // New import
const ErrorHandler = require('../utils/errorHandler');
const mongoose = require('mongoose');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { success, error } = require('../utils/responseHandler');
const logger = require('../utils/logger');
const {
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
  creditsToInr,
  inrToCredits,
  creditsToPaise,
  CREDIT_VALUE_INR,
} = require('../config/creditConfig');
const razorpayService = require('../services/razorpayService'); // Import Razorpay Service
const createPurchaseTransaction = asyncHandler(async (req, res, next) => {
  const { entityId, amount } = req.body;
  logger.info('[Wallet] createPurchaseTransaction - amount: %s, entityId: %s', amount, entityId);
  const amountInPaise = Math.round(amount * 100); // Convert rupees to paise
  logger.info('[Wallet] amount in rupees: %s, amountInPaise: %s', amount, amountInPaise);

  const professionalId = req.user.user_id; // Using user_id from req.user as per schema

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createPurchaseTransaction | User: ${professionalId} | Details: Initiating purchase transaction for entity ${entityId} amount ${amount}`,
  );

  if (!entityId || !amountInPaise || amountInPaise <= 0) {
    return next(new ErrorHandler('Please provide valid entityId and amount', 400));
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const professionalUser = await User.findById(professionalId).session(session); // Get user for notifications etc.
    if (!professionalUser) {
      throw new ErrorHandler('Professional not found', 404);
    }

    // Calculate professional's current credit balance by aggregating CreditPoint
    const professionalCreditResult = await CreditPoint.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(professionalId),
          status: 'ACTIVE',
          expiryDate: { $gt: new Date() },
        },
      },
      {
        $group: { _id: null, totalPoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } },
      },
    ]).session(session);

    const professionalCreditBalance =
      professionalCreditResult.length > 0 ? professionalCreditResult[0].totalPoints : 0;
    const professionalCreditBalanceInPaise = creditsToPaise(professionalCreditBalance);

    if (professionalCreditBalanceInPaise < amountInPaise) {
      throw new ErrorHandler('Insufficient credit balance', 400);
    }

    const entity = await Entity.findById(entityId).session(session);
    if (!entity) {
      throw new ErrorHandler('Entity not found', 404);
    }

    // Deduct CreditPoints using FIFO helper (rate from creditConfig)
    const amountInPoints = inrToCredits(amountInPaise / 100);
    const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
    await deductCreditPointsFIFO(professionalId, amountInPoints, entityId, 'Entity', session);

    // Create positive CreditPoint for the entity's owner (receiving).
    if (entity.owner) {
      await CreditPoint.create(
        [
          {
            userId: entity.owner,
            points: amountInPoints,
            amount: creditsToInr(amountInPoints),
            source: 'PURCHASE',
            sourceId: entityId,
            onModel: 'Entity',
            remarks: `Received ${amountInPoints} credits from ${professionalUser.name}`,
            status: 'ACTIVE',
          },
        ],
        { session },
      );
    } else {
      logger.warn(
        'Entity %s (ID: %s) has no owner to receive credit points.',
        entity.name,
        entityId,
      );
      // Depending on business logic, this might be an error or points could go to a 'system' user
    }

    // Increment entity's walletBalance atomically (re-added)
    await Entity.findByIdAndUpdate(
      entityId,
      { $inc: { walletBalance: amountInPaise } }, // Increment by paise directly
      { session, new: true },
    );

    // Create WalletTransaction record (if still needed for audit trail for this type of transaction)
    const walletTransaction = await WalletTransaction.create(
      [
        {
          professionalId: professionalId,
          entityId: entityId,
          amount: amountInPaise, // Store in Paise
          type: 'purchase',
          status: 'completed',
        },
      ],
      { session },
    );

    await session.commitTransaction();
    session.endSession();

    // Send notifications
    await createAndQueueNotification(
      professionalId,
      NOTIFICATION_TYPES.PURCHASE,
      'purchase_success_professional',
      { amount: amountInPoints, entityName: entity.name },
      'Purchase Successful',
      `You have successfully spent ${amountInPoints} credit points at ${entity.name}.`,
      { url: '/booking/credits' },
    );

    if (entity.owner) {
      await createAndQueueNotification(
        entity.owner,
        NOTIFICATION_TYPES.PURCHASE,
        'purchase_success_entity',
        { amount: amountInPoints, professionalName: professionalUser.name },
        'Credits Received',
        `You have received ${amountInPoints} credit points from ${professionalUser.name}.`,
        { url: '/entity-manager/wallet' },
      );
    }

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPurchaseTransaction | User: ${professionalId} | Status: Success | Details: Transaction completed`,
    );

    res.status(201).json({
      success: true,
      message: 'Purchase transaction completed successfully',
      transaction: walletTransaction[0],
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPurchaseTransaction | User: ${professionalId} | Status: Error | Details: ${error.message}`,
    );
    return next(error);
  }
});
const createSendMoneyOrder = asyncHandler(async (req, res, next) => {
  const { entityId, amount, pointsToRedeem = 0 } = req.body;
  const professionalId = req.user.user_id;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createSendMoneyOrder | User: ${professionalId} | Details: Creating send money order for entity ${entityId}`,
  );

  if (!entityId || !amount || amount <= 0) {
    return next(new ErrorHandler('Please provide valid entityId and amount', 400));
  }

  // Double check that the user actually has the points they are trying to redeem
  const professionalCreditResult = await CreditPoint.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(professionalId),
        status: 'ACTIVE',
        expiryDate: { $gt: new Date() },
      },
    },
    { $group: { _id: null, totalPoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } } },
  ]);
  const professionalCreditBalance =
    professionalCreditResult.length > 0 ? professionalCreditResult[0].totalPoints : 0;

  if (pointsToRedeem > professionalCreditBalance) {
    return next(
      new ErrorHandler(
        `Insufficient credit balance. You have ${professionalCreditBalance} points available, but tried to redeem ${pointsToRedeem}. Please refresh the page and try again.`,
        400,
      ),
    );
  }

  const creditsRedeemed = calculateCreditsToRedeem(pointsToRedeem, amount);
  const redeemPointsValueInINR = calculateRedeemValueInr(creditsRedeemed, amount);
  const amountInPaise = Math.round(amount * 100);
  const redeemPointsValueInPaise = creditsToPaise(creditsRedeemed);
  const finalAmountInPaise = Math.max(0, amountInPaise - Math.min(redeemPointsValueInPaise, amountInPaise));

  // ── Credit-only path (no Razorpay payment needed) ────────────────────────
  // When the full amount is covered by credits, we must NOT create a pending
  // record and rely on a second "verify" call from the frontend that may never
  // arrive. Instead, finalize the transaction atomically right here.
  if (finalAmountInPaise === 0) {
    const order = {
      id: `order_free_${Date.now()}`,
      amount: 0,
      currency: 'INR',
      status: 'captured',
    };

    // Create the record first so finalizeWalletTransaction has an ID to work with
    const walletTransaction = await WalletTransaction.create({
      professionalId: professionalId,
      entityId: entityId,
      amount: amountInPaise,
      pointsRedeemed: creditsRedeemed,
      type: 'purchase',
      status: 'pending',
      orderId: order.id,
    });

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createSendMoneyOrder | User: ${professionalId} | Details: Credit-only order — auto-finalizing inline`,
    );

    const { finalizeWalletTransaction } = require('../services/walletFinalizationService');
    const result = await finalizeWalletTransaction(walletTransaction._id, {
      orderId: order.id,
      paymentId: 'CREDIT_ONLY',
      isFreeBooking: true,
    });

    if (!result.success) {
      logger.error(
        `[TRANSACTION] [${new Date().toISOString()}] Action: createSendMoneyOrder | User: ${professionalId} | Status: Error | Details: Inline finalization failed — ${result.reason}`,
      );
      return next(new ErrorHandler(result.reason || 'Payment failed during credit deduction', 500));
    }

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createSendMoneyOrder | User: ${professionalId} | Status: Success | Details: Credit-only transaction completed inline`,
    );

    return res.status(200).json({
      success: true,
      order,
      transactionId: walletTransaction._id,
      finalAmount: 0,
      redeemPointsValue: redeemPointsValueInINR,
      completed: true, // Signal to frontend: no verify step needed
      transaction: result.transaction,
    });
  }

  // ── Razorpay payment path (partial or full cash payment) ─────────────────
  const order = await razorpayService.createRazorpayOrder(finalAmountInPaise / 100, 'INR');

  const walletTransaction = await WalletTransaction.create({
    professionalId: professionalId,
    entityId: entityId,
    amount: amountInPaise,
    pointsRedeemed: creditsRedeemed,
    type: 'purchase',
    status: 'pending',
    orderId: order?.id || null,
  });

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createSendMoneyOrder | User: ${professionalId} | Status: Success | Details: Razorpay order created`,
  );

  try {
    const { agenda } = require('../agenda/agendaManager');
    if (agenda) {
      agenda.schedule('in 15 minutes', 'expire_wallet_transaction', {
        transactionId: walletTransaction._id,
      });
      logger.info(
        `[Agenda] Scheduled expire_wallet_transaction for wallet transaction ${walletTransaction._id}`,
      );
    }
  } catch (agendaErr) {
    logger.error(
      `[Agenda] Failed to schedule expire_wallet_transaction for ${walletTransaction._id}:`,
      agendaErr.message,
    );
  }

  res.status(200).json({
    success: true,
    order,
    transactionId: walletTransaction._id,
    finalAmount: finalAmountInPaise / 100,
    redeemPointsValue: redeemPointsValueInINR,
  });
});

const verifySendMoneyPayment = asyncHandler(async (req, res, next) => {
  const { orderId, paymentId, signature, transactionId } = req.body;
  const professionalId = req.user.user_id;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: verifySendMoneyPayment | User: ${professionalId} | Details: Verifying payment for transaction ${transactionId}`,
  );

  const isFreeTransaction = paymentId === 'CREDIT_ONLY' || paymentId === 'PROMO_FREE';
  if (orderId && paymentId && signature && !isFreeTransaction) {
    const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid) return next(new ErrorHandler('Invalid payment signature', 400));
  }

  const { finalizeWalletTransaction } = require('../services/walletFinalizationService');

  const result = await finalizeWalletTransaction(transactionId, {
    orderId,
    paymentId,
    signature,
    isFreeBooking: isFreeTransaction,
  });

  if (result.success) {
    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: verifySendMoneyPayment | User: ${professionalId} | Status: Success | Details: Payment verified`,
    );

    return res.status(200).json({
      success: true,
      message: result.isDuplicate
        ? 'Transaction already completed'
        : 'Payment completed successfully',
      transaction: result.transaction,
    });
  } else {
    // Attempt recovery marking
    try {
      if (transactionId && paymentId && !isFreeTransaction) {
        const WalletTransaction = require('../models/walletTransaction');
        const transaction = await WalletTransaction.findById(transactionId);
        if (transaction && transaction.status === 'pending') {
          const payment = await razorpayService.fetchPayment(paymentId).catch(() => null);
          if (payment && payment.status === 'captured') {
            transaction.status = 'payment_captured_wallet_failed';
            transaction.paymentId = paymentId;
            await transaction.save();
          }
        }
      }
    } catch (recoveryErr) {
      logger.error('Failed to mark wallet transaction for recovery: %O', recoveryErr);
    }
    return next(new ErrorHandler(result.reason || 'Transaction failed', 400));
  }
});

const createCashoutRequest = asyncHandler(async (req, res, next) => {
  const { amount } = req.body;
  const amountInPaise = Math.round(amount * 100); // Convert to cents

  let entityId = req.user.entity_id;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: createCashoutRequest | User: ${req.user.user_id} | Details: Requesting cashout ${amountInPaise}`,
  );

  if (!entityId) {
    const userId = req.user.user_id;
    const entity = await Entity.findOne({ owner: userId });
    if (entity) {
      entityId = entity._id;
    }
  }

  if (!entityId || !amountInPaise || amountInPaise <= 0) {
    return next(new ErrorHandler('Please provide valid entityId and amount', 400));
  }

  const session = await mongoose.startSession();

  try {
    const walletTransaction = await session.withTransaction(async (session) => {
      // Pessimistic lock on the Entity to serialize concurrent cashout requests
      const entity = await Entity.findOneAndUpdate(
        { _id: entityId },
        { $set: { updatedAt: new Date() } },
        { new: true, session },
      );

      if (!entity) {
        throw new Error('Entity not found');
      }

      if (entity.walletBalance < amountInPaise) {
        throw new Error('Insufficient wallet balance for cashout');
      }

      // Check if entity has bank details
      if (!entity.bankDetails || !entity.bankDetails.accountNumber || !entity.bankDetails.ifsc) {
        throw new Error('Please add bank details to your entity profile before requesting cashout');
      }

      // Frequency Validation
      if (entity.cashoutFrequency && entity.cashoutFrequency !== 'Manual') {
        if (entity.lastCashoutDate) {
          const now = new Date();
          const lastDate = new Date(entity.lastCashoutDate);
          const diffTime = Math.abs(now - lastDate);
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

          let requiredDays = 0;
          if (entity.cashoutFrequency === 'Weekly') requiredDays = 7;
          else if (entity.cashoutFrequency === 'Biweekly') requiredDays = 14;
          else if (entity.cashoutFrequency === 'Monthly') requiredDays = 30;

          if (diffDays < requiredDays) {
            throw new Error(
              `You can only cashout ${entity.cashoutFrequency}. Next cashout available in ${requiredDays - diffDays} days.`,
            );
          }
        }
      }

      // Pending Balance Validation
      const pendingRequests = await WalletTransaction.aggregate([
        {
          $match: {
            entityId: new mongoose.Types.ObjectId(entityId),
            type: 'cashout-request',
            status: 'pending',
          },
        },
        { $group: { _id: null, totalPending: { $sum: '$amount' } } },
      ]).session(session);

      const totalPendingAmount = pendingRequests.length > 0 ? pendingRequests[0].totalPending : 0;

      if (entity.walletBalance - totalPendingAmount < amountInPaise) {
        throw new Error('Insufficient wallet balance considering your pending cashout requests');
      }

      const newTransaction = await WalletTransaction.create(
        [
          {
            professionalId: null,
            entityId,
            amount: amountInPaise, // Store in paise
            type: 'cashout-request',
            status: 'pending',
          },
        ],
        { session },
      );

      return newTransaction[0];
    });

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createCashoutRequest | User: ${req.user.user_id} | Status: Success | Details: Cashout request created`,
    );

    try {
      const entityDoc = await Entity.findById(entityId).select('name');
      const admins = await User.find({ role: 'admin' });
      for (const admin of admins) {
        await createAndQueueNotification(
          admin._id,
          NOTIFICATION_TYPES.GENERAL,
          'cashout_request_admin',
          { entityName: entityDoc?.name || 'A workspace', amount: amountInPaise / 100 },
          'New Cashout Request',
          `${entityDoc?.name || 'A workspace'} requested a cashout of ₹${amountInPaise / 100}`,
          { url: '/admin/finance/cashout' },
          null,
          'New Cashout Request Received',
          'cashout_request_admin_email',
          { entityName: entityDoc?.name || 'A workspace', amount: amountInPaise / 100 },
        );
      }
    } catch (notifErr) {
      logger.error('Failed to send admin notifications for cashout request: %O', notifErr);
    }

    res.status(201).json({
      success: true,
      message: 'Cashout request created successfully',
      transaction: walletTransaction,
    });
  } catch (error) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createCashoutRequest | User: ${req.user.user_id} | Status: Error | Details: ${error.message}`,
    );
    return res.status(error.message === 'Entity not found' ? 404 : 400).json({
      success: false,
      message: error.message,
    });
  } finally {
    await session.endSession();
  }
});

const getEntityWalletTransactions = asyncHandler(async (req, res, next) => {
  const userId = req.user.user_id;

  // Find entity owned by this user
  let entityId = req.user.entity_id;
  if (!entityId) {
    const entity = await Entity.findOne({ owner: userId });
    if (!entity) {
      return error(res, 404, 'Entity not found for this user');
    }
    entityId = entity._id;
  }

  const transactions = await WalletTransaction.find({ entityId })
    .populate('professionalId', 'name email')
    .populate({
      path: 'platformRevenueTransactionId',
      populate: {
        path: 'commissionRuleId',
        select: 'name ruleType'
      }
    })
    .sort({ createdAt: -1 })
    .lean();

  success(res, 200, 'Entity wallet transactions fetched successfully', { data: transactions });
});

const completeCashout = asyncHandler(async (req, res, next) => {
  const { transactionId } = req.body;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: completeCashout | User: ${req.user?.user_id || 'unknown'} | Details: Completing cashout for transaction ${transactionId}`,
  );

  if (!transactionId) {
    return next(new ErrorHandler('Please provide transactionId', 400));
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  let entity;
  let walletTransaction;
  try {
    walletTransaction = await WalletTransaction.findById(transactionId).session(session);

    if (!walletTransaction) {
      throw new ErrorHandler('Wallet transaction not found', 404);
    }
    if (walletTransaction.type !== 'cashout-request' || walletTransaction.status !== 'pending') {
      throw new ErrorHandler('Invalid transaction for cashout completion', 400);
    }

    entity = await Entity.findById(walletTransaction.entityId).session(session);
    if (!entity) {
      throw new ErrorHandler('Entity not found', 404);
    }

    // Double check balance
    if (entity.walletBalance < walletTransaction.amount) {
      throw new ErrorHandler('Insufficient wallet balance', 400);
    }

    walletTransaction.status = 'processing'; // Set to processing initially
    await walletTransaction.save({ session });

    // Decrement entity's walletBalance atomically and update lastCashoutDate
    await Entity.findByIdAndUpdate(
      walletTransaction.entityId,
      {
        $inc: { walletBalance: -walletTransaction.amount },
        $set: { lastCashoutDate: new Date() },
      },
      { session, new: true },
    );

    await session.commitTransaction();
    session.endSession();
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return next(new ErrorHandler(error.message || 'Cashout initialization failed', 500));
  }

  // --- OUTSIDE TRANSACTION: External Razorpay calls ---
  try {
    // 1. Create/Get Contact
    let contactId = entity.razorpayAccount?.contactId;
    if (!contactId) {
      const contactResponse = await razorpayService.createContact(
        entity.name,
        entity.email,
        entity.contact_no,
        'vendor',
        entity._id.toString(),
      );
      contactId = contactResponse.id;

      // Update Entity with Contact ID
      await Entity.findByIdAndUpdate(entity._id, { 'razorpayAccount.contactId': contactId });
    }

    // 2. Create/Get Fund Account
    let fundAccountId = entity.razorpayAccount?.fundAccountId;
    if (!fundAccountId) {
      const fundAccountResponse = await razorpayService.createFundAccount(
        contactId,
        'bank_account',
        {
          name: entity.bankDetails.beneficiaryName || entity.name,
          ifsc: entity.bankDetails.ifsc,
          account_number: entity.bankDetails.accountNumber,
        },
      );
      fundAccountId = fundAccountResponse.id;

      await Entity.findByIdAndUpdate(entity._id, {
        'razorpayAccount.fundAccountId': fundAccountId,
      });
    }

    // 3. Initiate Payout
    const payoutResponse = await razorpayService.createPayout(
      process.env.RAZORPAY_ACCOUNT_NUMBER, // Ensure this env var is set or handle it
      fundAccountId,
      walletTransaction.amount / 100, // Amount in rupees
      'INR',
      'IMPS',
      'payout',
      true,
      walletTransaction._id.toString(),
    );

    walletTransaction.payoutId = payoutResponse.id;
    await walletTransaction.save();

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: completeCashout | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Cashout initiated`,
    );

    res.status(200).json({
      success: true,
      message: 'Cashout initiated successfully',
      transaction: walletTransaction,
      payout: payoutResponse,
    });
  } catch (error) {
    // If Razorpay error, refund the previously deducted balance
    logger.error('Cashout Error (Razorpay): %O', error);

    const fallbackSession = await mongoose.startSession();
    try {
      await fallbackSession.withTransaction(async (session) => {
        walletTransaction.status = 'failed';
        walletTransaction.failureReason =
          typeof error.message === 'string' ? error.message.substring(0, 200) : 'Razorpay error';
        await walletTransaction.save({ session });

        // Refund the entity
        await Entity.findByIdAndUpdate(
          walletTransaction.entityId,
          { $inc: { walletBalance: walletTransaction.amount } },
          { session, new: true },
        );
      });

      logger.error(
        `[TRANSACTION] [${new Date().toISOString()}] Action: completeCashout | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: ${error.message} - Wallet balance refunded`,
      );
    } catch (fallbackError) {
      logger.error(
        `[TRANSACTION] CRITICAL FAIL: Could not rollback cashout for transaction ${walletTransaction._id}: %O`,
        fallbackError,
      );
    } finally {
      await fallbackSession.endSession();
    }

    return next(new ErrorHandler(error.message || 'Cashout failed at payment gateway', 500));
  }
});

const manualSettleCashout = asyncHandler(async (req, res, next) => {
  const { transactionId } = req.body;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: manualSettleCashout | User: ${req.user?.user_id || 'unknown'} | Details: Manually settling cashout for transaction ${transactionId}`,
  );

  if (!transactionId) {
    return next(new ErrorHandler('Please provide transactionId', 400));
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  let entity;
  let walletTransaction;
  try {
    walletTransaction = await WalletTransaction.findById(transactionId).session(session);

    if (!walletTransaction) {
      throw new ErrorHandler('Wallet transaction not found', 404);
    }
    if (walletTransaction.type !== 'cashout-request' || walletTransaction.status !== 'pending') {
      throw new ErrorHandler('Invalid transaction for manual settlement', 400);
    }

    entity = await Entity.findById(walletTransaction.entityId).session(session);
    if (!entity) {
      throw new ErrorHandler('Entity not found', 404);
    }

    // Double check balance
    if (entity.walletBalance < walletTransaction.amount) {
      throw new ErrorHandler('Insufficient wallet balance', 400);
    }

    walletTransaction.status = 'completed';
    walletTransaction.payoutId = 'MANUAL_SETTLEMENT'; // Add a flag or ID indicating manual
    await walletTransaction.save({ session });

    // Decrement entity's walletBalance atomically and update lastCashoutDate
    await Entity.findByIdAndUpdate(
      walletTransaction.entityId,
      {
        $inc: { walletBalance: -walletTransaction.amount },
        $set: { lastCashoutDate: new Date() },
      },
      { session, new: true },
    );

    await session.commitTransaction();
    session.endSession();

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: manualSettleCashout | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Cashout manually settled`,
    );

    res.status(200).json({
      success: true,
      message: 'Cashout manually settled successfully',
      transaction: walletTransaction,
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return next(new ErrorHandler(error.message || 'Manual settlement failed', 500));
  }
});

const rejectCashout = asyncHandler(async (req, res, next) => {
  const { transactionId } = req.body;

  if (!transactionId) {
    return next(new ErrorHandler('Please provide transactionId', 400));
  }

  const walletTransaction = await WalletTransaction.findById(transactionId);

  if (!walletTransaction) {
    return next(new ErrorHandler('Wallet transaction not found', 404));
  }
  if (walletTransaction.type !== 'cashout-request' || walletTransaction.status !== 'pending') {
    throw new ErrorHandler('Invalid transaction for cashout rejection', 400);
  }

  walletTransaction.status = 'rejected';
  await walletTransaction.save();

  res.status(200).json({
    success: true,
    message: 'Cashout request rejected successfully',
    transaction: walletTransaction,
  });
});

const getWalletDetails = asyncHandler(async (req, res, next) => {
  const userId = req.user.user_id;

  const creditPointsResult = await CreditPoint.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        status: 'ACTIVE',
        expiryDate: { $gt: new Date() },
      },
    },
    { $group: { _id: null, totalPoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } } },
  ]);

  const creditBalance = creditPointsResult.length > 0 ? creditPointsResult[0].totalPoints : 0;

  // Fetch Entity Wallet Balance if user is an owner or manager
  let entityWalletBalance = 0;
  let entityId = req.user.entity_id;
  let cashoutFrequency = 'Manual';
  let lastCashoutDate = null;

  if (!entityId) {
    const entity = await Entity.findOne({ owner: userId }).lean();
    if (entity) {
      entityId = entity._id;
      entityWalletBalance = entity.walletBalance || 0;
      cashoutFrequency = entity.cashoutFrequency;
      lastCashoutDate = entity.lastCashoutDate;
    }
  } else {
    const entity = await Entity.findById(entityId).lean();
    if (entity) {
      entityWalletBalance = entity.walletBalance || 0;
      cashoutFrequency = entity.cashoutFrequency;
      lastCashoutDate = entity.lastCashoutDate;
    }
  }

  // NOTE: Removed unsafe recalculation fallback (audit fix #5).
  // walletBalance via $inc operations is the source of truth.
  // If drift is suspected, use a dedicated admin reconciliation endpoint.

  logger.info('[Wallet] Final entityWalletBalance: %s', entityWalletBalance);

  success(res, 200, 'Wallet details fetched successfully', {
    creditBalance: creditBalance,
    creditBalanceInINR: creditsToInr(creditBalance),
    creditValueInINR: CREDIT_VALUE_INR,
    entityWalletBalance: entityWalletBalance,
    cashoutFrequency,
    lastCashoutDate,
  });
});

const getPaymentMethods = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paymentMethods = await PaymentMethod.find({ user: userId }).lean();

  success(res, 200, 'Payment methods fetched successfully', { data: paymentMethods });
});

const addPaymentMethod = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { cardType, last4, expirationMonth, expirationYear, cardholderName, isDefault } = req.body;

  const newPaymentMethod = new PaymentMethod({
    user: userId,
    cardType,
    last4,
    expirationMonth,
    expirationYear,
    cardholderName,
    isDefault,
  });

  await newPaymentMethod.save();

  success(res, 201, 'Payment method added successfully', { data: newPaymentMethod });
});

const deletePaymentMethod = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user.user_id;

  const paymentMethod = await PaymentMethod.findOneAndDelete({ _id: id, user: userId });

  if (!paymentMethod) {
    return error(res, 404, 'Payment method not found or not authorized');
  }

  success(res, 200, 'Payment method deleted successfully');
});

const getWalletTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const transactions = await WalletTransaction.find({
    professionalId: userId,
    status: { $ne: 'failed' },
  })
    .populate('entityId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  success(res, 200, 'Wallet transactions fetched successfully', { data: transactions });
});

const getAllCashoutRequests = asyncHandler(async (req, res) => {
  const requests = await WalletTransaction.find({ type: 'cashout-request' })
    .populate({
      path: 'entityId',
      select: 'name email walletBalance owner bankDetails',
      populate: { path: 'owner', select: 'name' },
    })
    .sort({ createdAt: -1 })
    .lean();

  success(res, 200, 'Cashout requests fetched successfully', { data: requests });
});

const addMoneyToWallet = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { amount } = req.body; // amount in base unit (e.g., INR)

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: addMoneyToWallet | User: ${userId} | Details: Adding money ${amount}`,
  );

  if (!amount || amount <= 0) {
    return error(res, 400, 'Amount must be a positive number');
  }

  const amountInPoints = inrToCredits(amount);

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  // Create a new CreditPoint entry for the added money (rate from creditConfig)
  await CreditPoint.create({
    userId: userId,
    points: amountInPoints,
    amount: creditsToInr(amountInPoints),
    source: 'MANUAL_ADD',
    remarks: `Manual addition of ${amountInPoints} credits (₹${amount}) to wallet`,
    status: 'ACTIVE',
  });

  // Re-calculate the new total credit balance by aggregating CreditPoint
  const creditPointsResult = await CreditPoint.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), status: 'ACTIVE' } },
    { $group: { _id: null, totalPoints: { $sum: { $subtract: ['$points', '$redeemedPoints'] } } } },
  ]);
  const newCreditBalance = creditPointsResult.length > 0 ? creditPointsResult[0].totalPoints : 0;

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: addMoneyToWallet | User: ${userId} | Status: Success | Details: Added money successfully`,
  );

  success(res, 200, 'Money added to wallet successfully', {
    newCreditBalance: newCreditBalance,
  });
});

module.exports = {
  createPurchaseTransaction,
  createCashoutRequest,
  completeCashout,
  manualSettleCashout,
  rejectCashout,
  getWalletDetails,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  getWalletTransactions,
  getEntityWalletTransactions,
  addMoneyToWallet,
  getAllCashoutRequests,
  createSendMoneyOrder,
  verifySendMoneyPayment,
};
