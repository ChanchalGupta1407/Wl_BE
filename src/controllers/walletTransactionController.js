const asyncHandler = require('../utils/asyncErrorHandler');
const WalletTransaction = require('../models/walletTransaction');
const User = require('../models/user');
const Entity = require('../models/entity');
const ErrorHandler = require('../middlewares/errorHandler');
const mongoose = require('mongoose');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');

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
    return next(new ErrorHandler('Invalid transaction for cashout rejection', 400));
  }

  walletTransaction.status = 'rejected';
  await walletTransaction.save();

  res.status(200).json({
    success: true,
    message: 'Cashout request rejected successfully',
    transaction: walletTransaction,
  });
});

module.exports = {
  createPurchaseTransaction,
  createCashoutRequest,
  completeCashout,
  rejectCashout,
};
