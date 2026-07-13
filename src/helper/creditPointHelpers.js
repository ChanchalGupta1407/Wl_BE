const mongoose = require('mongoose');
const CreditPoint = require('../models/creditpoint');
const User = require('../models/user');
const ErrorHandler = require('../utils/errorHandler'); // For custom errors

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
      bookingId: referenceId, // Using bookingId field as per CreditPoint schema's redemptions array element
      points: pointsToUseFromEntry,
      amount: pointsToUseFromEntry, // Assuming 1 point = 1 unit for amount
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
        amount: -totalDeducted, // Monetary value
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

module.exports = {
  deductCreditPointsFIFO,
};
