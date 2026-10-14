const mongoose = require('mongoose');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const ErrorHandler = require('../utils/errorHandler');
const { creditsToInr } = require('../config/creditConfig');

const deductCreditPointsFIFO = async (userId, pointsToDeduct, referenceId, onModel, session) => {
  if (pointsToDeduct <= 0) return 0;

  // Acquire pessimistic write-lock on the user document to serialize concurrent wallet deductions
  const userLock = await User.findOneAndUpdate(
    { _id: userId },
    { $set: { updatedAt: new Date() } },
    { session, new: true },
  );

  if (!userLock) {
    throw new ErrorHandler('User not found while acquiring wallet lock.', 404);
  }

  // Get user's available credits (FIFO - oldest first, and non-expired)
  const creditEntries = await CreditPoint.find({
    userId: userId,
    status: 'ACTIVE',
    expiryDate: { $gt: new Date() }, // Only consider non-expired points
    $expr: { $gt: [{ $subtract: ['$points', '$redeemedPoints'] }, 0] }, // Points still available
  })
    .sort({ expiryDate: 1, createdAt: 1 }) // Prioritize by expiry date, then creation date
    .session(session);

  if (creditEntries.length === 0) {
    throw new ErrorHandler('No credit points available for redemption.', 400);
  }

  let remainingToDeduct = pointsToDeduct;
  let totalDeducted = 0;
  const processedCreditPointIds = []; // To track which credit points were used

  for (const creditEntry of creditEntries) {
    if (remainingToDeduct <= 0) break;

    const availableFromEntry = creditEntry.points - (creditEntry.redeemedPoints || 0);
    const pointsToUseFromEntry = Math.min(availableFromEntry, remainingToDeduct);

    // Update the credit entry
    creditEntry.redeemedPoints = (creditEntry.redeemedPoints || 0) + pointsToUseFromEntry;
    creditEntry.redemptions.push({
      bookingId: referenceId,
      points: pointsToUseFromEntry,
      amount: creditsToInr(pointsToUseFromEntry),
      redeemedAt: new Date(),
    });

    if (creditEntry.points === creditEntry.redeemedPoints) {
      creditEntry.status = 'REDEEMED'; // Fully redeemed
    }
    await creditEntry.save({ session });

    totalDeducted += pointsToUseFromEntry;
    remainingToDeduct -= pointsToUseFromEntry;
    processedCreditPointIds.push(creditEntry._id);
  }

  if (remainingToDeduct > 0) {
    throw new ErrorHandler(
      `Insufficient points. You only have ${totalDeducted} points available, but tried to deduct ${pointsToDeduct}.`,
      400,
    );
  }

  // Create a negative CreditPoint entry to log the overall deduction transaction
  await CreditPoint.create(
    [
      {
        userId: userId,
        points: -totalDeducted, // Negative to indicate deduction
        amount: -creditsToInr(totalDeducted),
        source: 'BOOKING_DISCOUNT',
        sourceId: referenceId,
        bookingId: onModel === 'Booking' ? referenceId : null,
        onModel: onModel,
        remarks: `Deducted ${totalDeducted} points for transaction ${referenceId}`,
        status: 'REDEEMED', // This is the overall deduction transaction
      },
    ],
    { session },
  );

  return totalDeducted; // Return actual points deducted
};

// A lot that expired while its points were spent would otherwise come back dead on arrival.
const REFUND_EXPIRY_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * A user's spendable credit balance: unredeemed points summed across every ACTIVE,
 * unexpired lot. This is the same aggregation that backs
 * GET /api/creditpoints/user/:userId/balance — the number the frontend shows the user.
 * Anything that gates spending on a balance must read it from here, not from a
 * denormalised field, or the two drift.
 *
 * @param {string|ObjectId} userId
 * @param {ClientSession} [session]
 * @returns {Promise<number>} available credit points
 */
const getAvailableCreditBalance = async (userId, session) => {
  const aggregation = CreditPoint.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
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
  ]);

  if (session) aggregation.session(session);
  const [result] = await aggregation;

  return Math.max(0, result?.totalAvailablePoints || 0);
};

/**
 * Reverses credit redemptions made against a booking or food order.
 *
 * Points go back onto the *original* lots rather than being reissued as a fresh grant,
 * so the user keeps their original expiry dates instead of having the clock reset.
 * Also voids the negative mirror rows deductCreditPointsFIFO wrote for this reference.
 *
 * @param {string|ObjectId} userId
 * @param {string|ObjectId} referenceId - the booking or food order the credits were spent on
 * @param {object} [options]
 * @param {string} [options.reason] - remark written on the voided deduction rows
 * @param {ClientSession} [options.session]
 * @returns {Promise<number>} points returned to the user
 */
const restoreRedeemedCredits = async (userId, referenceId, options = {}) => {
  const { reason = 'Redemption reverted', session, onModel = 'Booking' } = options;

  const entries = await CreditPoint.find({
    userId,
    'redemptions.bookingId': referenceId,
  }).session(session);

  let totalRestored = 0;

  for (const entry of entries) {
    let restoredFromEntry = 0;

    // One lot can hold several redemptions against the same reference — a booking that
    // was later extended spends credits twice under the same id — so return every match,
    // not just the first one.
    for (let i = entry.redemptions.length - 1; i >= 0; i--) {
      const redemption = entry.redemptions[i];
      if (redemption.bookingId && redemption.bookingId.toString() === referenceId.toString()) {
        restoredFromEntry += redemption.points || 0;
        entry.redemptions.splice(i, 1);
      }
    }

    if (restoredFromEntry === 0) continue;

    entry.redeemedPoints = Math.max(0, (entry.redeemedPoints || 0) - restoredFromEntry);

    if (entry.status === 'REDEEMED') {
      entry.status = 'ACTIVE';
    }

    if (entry.expiryDate && entry.expiryDate <= new Date()) {
      entry.expiryDate = new Date(Date.now() + REFUND_EXPIRY_GRACE_MS);
      entry.remarks =
        (entry.remarks ? entry.remarks + ' | ' : '') + 'Expiry extended by 3 days due to refund';
    }

    await entry.save({ session });
    totalRestored += restoredFromEntry;
  }

  await CreditPoint.updateMany(
    { userId, sourceId: referenceId, points: { $lt: 0 } },
    { $set: { status: 'REVERTED', remarks: reason } },
    { session },
  );

  if (totalRestored > 0) {
    const venueText = options.venueName ? ` (${options.venueName})` : '';
    await CreditPoint.create(
      [
        {
          userId: userId,
          points: totalRestored,
          amount: creditsToInr(totalRestored),
          source: 'CANCELLATION_CREDIT_RESTORE',
          sourceId: referenceId,
          bookingId: referenceId,
          onModel: onModel,
          remarks: `Restored ${totalRestored} redeemed points for cancelled ${onModel === 'FoodOrder' ? 'food order' : 'booking'}${venueText}`,
          status: 'ACTIVE',
        },
      ],
      { session },
    );
  }

  return totalRestored;
};

module.exports = {
  deductCreditPointsFIFO,
  getAvailableCreditBalance,
  restoreRedeemedCredits,
};
