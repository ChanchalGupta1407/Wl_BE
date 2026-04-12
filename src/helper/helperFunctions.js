const CreditPoint = require('../models/creditpoint');
// Helper function: Redeem points
const redeemPoints = async (userId, pointsToRedeem, bookingId, session) => {
    if (!pointsToRedeem || pointsToRedeem <= 0) return 0;

    // Get user's available credits (FIFO - oldest first)
    const credits = await CreditPoint.find({
        userId,
        $expr: { $gt: [{ $subtract: ['$points', '$redeemedPoints'] }, 0] },
    })
        .sort({ createdAt: 1 })
        .session(session);

    if (credits.length === 0) {
        throw new Error('No credit points available for redemption');
    }
    let remainingPoints = pointsToRedeem;
    let totalRedeemed = 0;

    // Process redemption from available credits
    for (const credit of credits) {
        if (remainingPoints <= 0) break;

        const availablePoints = credit.points - (credit.redeemedPoints || 0);
        const pointsToDeduct = Math.min(availablePoints, remainingPoints);

        // Update the credit entry
        credit.redeemedPoints = (credit.redeemedPoints || 0) + pointsToDeduct;
        credit.redemptions.push({
            bookingId: bookingId,
            points: pointsToDeduct,
            amount: pointsToDeduct,
            redeemedAt: new Date(),
        });

        await credit.save({ session });
        totalRedeemed += pointsToDeduct;
        remainingPoints -= pointsToDeduct;
    }

    if (remainingPoints > 0) {
        throw new Error(
            `Insufficient points. You only have ${pointsToRedeem - remainingPoints} points available.`,
        );
    }
    // Create a negative credit entry to track the redemption transaction
    await CreditPoint.create(
        [
            {
                userId: userId,
                bookingId: bookingId,
                amount: 0,
                points: -totalRedeemed, // Negative to indicate redemption
                redeemedPoints: totalRedeemed,
            },
        ],
        { session },
    );

    return totalRedeemed;
};

const validatePhoneNumber = (phone) => {
  if (!phone) return false;
  
  let phoneStr = phone.toString().trim();
  
  // If it's exactly 10 digits, prepend +91 for backward compatibility/default
  if (/^\d{10}$/.test(phoneStr)) {
    phoneStr = '+91' + phoneStr;
  }

  // Standard E.164-ish regex: + sign followed by 7 to 15 digits
  const regex = /^\+[1-9]\d{6,14}$/;

  return regex.test(phoneStr);
};

const formatPhoneNumber = (phone) => {
  if (!phone) return phone;
  let phoneStr = phone.toString().trim();
  if (/^\d{10}$/.test(phoneStr)) {
    return '+91' + phoneStr;
  }
  return phoneStr;
};

module.exports = {
    redeemPoints,
    validatePhoneNumber,
    formatPhoneNumber
};
