const asyncHandler = require('../utils/asyncErrorHandler');
const WalletTransaction = require('../models/walletTransaction');
const User = require('../models/user');
const Entity = require('../models/entity');
const PaymentMethod = require('../models/paymentMethod'); // New import
const CreditPoint = require('../models/creditpoint'); // New import
const ErrorHandler = require('../middlewares/errorHandler');
const mongoose = require('mongoose');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { success, error } = require('../utils/responseHandler');

const createPurchaseTransaction = asyncHandler(async (req, res, next) => {
  const { entityId, amount } = req.body;
  const amountInPaise = Math.round(amount * 100); // Convert to paise
  const professionalId = req.user.id; // Assuming req.user.id contains the professional's ID

  if (!entityId || !amountInPaise || amountInPaise <= 0) {
    return next(new ErrorHandler('Please provide valid entityId and amount', 400));
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const professional = await User.findById(professionalId).session(session);
    if (!professional) {
      throw new ErrorHandler('Professional not found', 404);
    }
    if (professional.creditsBalance < amountInPaise) {
      throw new ErrorHandler('Insufficient credit points', 400);
    }

    const entity = await Entity.findById(entityId).session(session);
    if (!entity) {
      throw new ErrorHandler('Entity not found', 404);
    }

    // Decrement professional's creditsBalance
    professional.creditsBalance -= amountInPaise;
    await professional.save({ session });

    // Increment entity's walletBalance atomically
    await Entity.findByIdAndUpdate(
      entityId,
      { $inc: { walletBalance: amountInPaise } },
      { session, new: true },
    );

    // Create WalletTransaction record
    const walletTransaction = await WalletTransaction.create(
      [
        {
          professionalId,
          entityId,
          amount: amountInPaise, // Store in paise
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
      { amount: amountInPaise / 100, entityName: entity.name }, // Convert back to display for message
      'Purchase Successful',
      `You have successfully spent ${amountInPaise / 100} credit points at ${entity.name}.`,
    );

    await createAndQueueNotification(
      entity.owner, // Assuming entity.owner is the user ID of the entity manager
      NOTIFICATION_TYPES.PURCHASE,
      'purchase_success_entity',
      { amount: amountInPaise / 100, professionalName: professional.name }, // Convert back to display for message
      'Credits Received',
      `You have received ${amountInPaise / 100} credit points from ${professional.name}.`,
    );

    res.status(201).json({
      success: true,
      message: 'Purchase transaction completed successfully',
      transaction: walletTransaction[0],
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return next(error);
  }
});

const createCashoutRequest = asyncHandler(async (req, res, next) => {
  const { amount } = req.body;
  const amountInPaise = Math.round(amount * 100); // Convert to cents
  const entityId = req.user.entity_id; // Assuming req.user.entity_id contains the entity's ID

  if (!entityId || !amountInPaise || amountInPaise <= 0) {
    return next(new ErrorHandler('Please provide valid entityId and amount', 400));
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return next(new ErrorHandler('Entity not found', 404));
  }

  if (entity.walletBalance < amountInPaise) {
    return next(new ErrorHandler('Insufficient wallet balance for cashout', 400));
  }

  const walletTransaction = await WalletTransaction.create({
    professionalId: null,
    entityId,
    amount: amountInPaise, // Store in paise
    type: 'cashout-request',
    status: 'pending',
  });

  res.status(201).json({
    success: true,
    message: 'Cashout request created successfully',
    transaction: walletTransaction,
  });
});

const completeCashout = asyncHandler(async (req, res, next) => {
  const { transactionId } = req.body;

  if (!transactionId) {
    return next(new ErrorHandler('Please provide transactionId', 400));
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const walletTransaction = await WalletTransaction.findById(transactionId).session(session);

    if (!walletTransaction) {
      throw new ErrorHandler('Wallet transaction not found', 404);
    }
    if (walletTransaction.type !== 'cashout-request' || walletTransaction.status !== 'pending') {
      throw new ErrorHandler('Invalid transaction for cashout completion', 400);
    }

    walletTransaction.status = 'completed';
    await walletTransaction.save({ session });

    const entity = await Entity.findById(walletTransaction.entityId).session(session);
    if (!entity) {
      throw new ErrorHandler('Entity not found', 404);
    }
    // Decrement entity's walletBalance atomically
    await Entity.findByIdAndUpdate(
      walletTransaction.entityId,
      { $inc: { walletBalance: -walletTransaction.amount } },
      { session, new: true },
    );

    await session.commitTransaction();
    session.endSession();

    res.status(200).json({
      success: true,
      message: 'Cashout completed successfully',
      transaction: walletTransaction,
    });
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    return next(error);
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
  const userId = req.user.user_id; // Use user_id from req.user

  const user = await User.findById(userId).select('creditPoints creditsBalance');

  if (!user) {
    return next(new ErrorHandler('User not found', 404));
  }

  success(res, 200, 'Wallet details fetched successfully', {
    creditsBalance: user.creditsBalance,
    creditPoints: user.creditPoints,
  });
});

const getPaymentMethods = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paymentMethods = await PaymentMethod.find({ user: userId });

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

  const transactions = await WalletTransaction.find({ professionalId: userId })
    .populate('entityId', 'name')
    .sort({ createdAt: -1 });

  success(res, 200, 'Wallet transactions fetched successfully', { data: transactions });
});

const addMoneyToWallet = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { amount } = req.body; // amount in base unit (e.g., INR)

  if (!amount || amount <= 0) {
    return error(res, 400, 'Amount must be a positive number');
  }

  const amountInPaise = Math.round(amount * 100);

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  user.creditsBalance += amountInPaise;
  await user.save();

  // Record the transaction
  const walletTransaction = new WalletTransaction({
    professionalId: userId,
    amount: amountInPaise,
    type: 'add-money',
    status: 'completed',
  });
  await walletTransaction.save();

  success(res, 200, 'Money added to wallet successfully', {
    newBalance: user.creditsBalance,
  });
});

const redeemCoins = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { points } = req.body;

  if (!points || points <= 0) {
    return error(res, 400, 'Points to redeem must be a positive number');
  }

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  if (user.creditPoints < points) {
    return error(res, 400, 'Insufficient credit points to redeem');
  }

  user.creditPoints -= points;
  // Assuming 1 credit point = 1 Rupee for redemption into creditsBalance
  user.creditsBalance += points * 100; // Convert points to paise for creditsBalance
  await user.save();

  // Record the transaction
  const walletTransaction = new WalletTransaction({
    professionalId: userId,
    amount: points * 100, // Amount in paise
    type: 'redeem-points',
    status: 'completed',
    points: -points, // Negative points for redemption
  });
  await walletTransaction.save();

  success(res, 200, 'Credit points redeemed successfully', {
    newCreditPoints: user.creditPoints,
    newCreditsBalance: user.creditsBalance,
  });
});

module.exports = {
  createPurchaseTransaction,
  createCashoutRequest,
  completeCashout,
  rejectCashout,
  getWalletDetails,
  getPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  getWalletTransactions,
  addMoneyToWallet,
  redeemCoins,
};
