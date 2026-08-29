const Booking = require('../models/booking');
const PaymentTransaction = require('../models/paymentTransaction');
const CreditPoint = require('../models/creditpoint');
const {
  calculateSpendCreditsEarned,
  calculateMaxSpendCreditsEarned,
  getRandomSpendCashbackPercent,
  creditsToInr,
} = require('../config/creditConfig');
const logger = require('../utils/logger');

const BOOKING_REWARD_SOURCES = ['BOOKING_PAYMENT', 'BOOKING'];
const FOOD_ORDER_REWARD_SOURCE = 'FOOD_ORDER_PAYMENT';

/**
 * Sum completed cash payments linked to a booking (initial only, no extensions).
 */
const getBookingEligibleCashSpend = async (booking) => {
  const txs = await PaymentTransaction.find({
    bookingId: booking._id,
    status: 'completed',
    type: 'booking', // Exclude 'extension'
  }).select('finalAmount');

  if (txs.length > 0) {
    return txs.reduce((sum, tx) => sum + Math.max(0, Number(tx.finalAmount) || 0), 0);
  }

  // Fallback if no transactions found (e.g. legacy or 100% credits/sub). 
  // Exclude extra_price which contains extension payments.
  const total = (Number(booking.total_price) || 0) - (Number(booking.extra_price) || 0);
  const redeemInr = Number(booking.redeemPointsValue) || 0;
  return Math.max(0, total - redeemInr);
};

/**
 * Award completion credits for a booking (idempotent).
 * Called when booking_status becomes COMPLETED after successful payment.
 */
const awardBookingCompletionCredits = async (bookingId) => {
  const booking = await Booking.findById(bookingId);
  if (!booking || !['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(booking.booking_status)) return 0;

  const eligibleSpend = await getBookingEligibleCashSpend(booking);
  const cashbackPercent = booking.cashback_percent ?? getRandomSpendCashbackPercent();
  const targetPoints = calculateSpendCreditsEarned(eligibleSpend, cashbackPercent);
  
  if (targetPoints <= 0) return 0;

  const existingRecords = await CreditPoint.find({
    userId: booking.user_id,
    $or: [{ sourceId: bookingId }, { bookingId }],
    source: { $in: BOOKING_REWARD_SOURCES },
    status: 'ACTIVE',
  });

  const alreadyAwardedPoints = existingRecords.reduce((sum, cp) => sum + cp.points, 0);
  const pointsToAward = targetPoints - alreadyAwardedPoints;

  if (pointsToAward <= 0) {
    if (booking.points_earned !== alreadyAwardedPoints) {
      await Booking.findByIdAndUpdate(booking._id, { points_earned: alreadyAwardedPoints });
    }
    return alreadyAwardedPoints;
  }

  const cashbackInr = creditsToInr(pointsToAward);
  await CreditPoint.create([
    {
      userId: booking.user_id,
      bookingId: booking._id,
      source: 'BOOKING_PAYMENT',
      sourceId: booking._id,
      onModel: 'Booking',
      amount: cashbackInr,
      points: pointsToAward,
      status: 'ACTIVE',
      remarks: `${Math.round(eligibleSpend * 100) / 100} spend @ ${cashbackPercent}% → total ${targetPoints} credits (awarding ${pointsToAward} points, ₹${cashbackInr} cashback)`,
    },
  ]);

  const newTotalEarned = alreadyAwardedPoints + pointsToAward;
  await Booking.findByIdAndUpdate(booking._id, {
    points_earned: newTotalEarned,
    ...(booking.cashback_percent == null ? { cashback_percent: cashbackPercent } : {}),
  });
  logger.info(
    `[CreditReward] Awarded ${pointsToAward} additional credits to user ${booking.user_id} for booking ${bookingId} (Total: ${newTotalEarned})`,
  );
  return newTotalEarned;
};

/**
 * Award credits when a food order is successfully delivered and paid.
 */
const awardFoodOrderCompletionCredits = async (order) => {
  if (!order || order.status !== 'DELIVERED') return 0;
  if (order.paymentStatus !== 'PAID') return 0;

  const existing = await CreditPoint.findOne({
    userId: order.customer,
    sourceId: order._id,
    source: FOOD_ORDER_REWARD_SOURCE,
    points: { $gt: 0 },
    status: 'ACTIVE',
  });
  if (existing) return existing.points;

  const eligibleSpend = Math.max(0, Number(order.finalAmount) || 0);
  const cashbackPercent = getRandomSpendCashbackPercent();
  const points = calculateSpendCreditsEarned(eligibleSpend, cashbackPercent);
  if (points <= 0) return 0;

  const cashbackInr = creditsToInr(points);
  await CreditPoint.create([
    {
      userId: order.customer,
      source: FOOD_ORDER_REWARD_SOURCE,
      sourceId: order._id,
      onModel: 'FoodOrder',
      amount: cashbackInr,
      points,
      status: 'ACTIVE',
      remarks: `Food order ${order.orderNumber} @ ${cashbackPercent}%: ${points} credits (₹${cashbackInr} cashback)`,
    },
  ]);

  logger.info(
    `[CreditReward] Awarded ${points} credits to user ${order.customer} for food order ${order._id}`,
  );
  return points;
};

/**
 * Revoke earned credits for a cancelled/refunded booking or order.
 */
const revokeEarnedCredits = async (userId, sourceId, reason) => {
  const activeRecords = await CreditPoint.find({
    userId,
    $or: [{ sourceId }, { bookingId: sourceId }],
    points: { $gt: 0 },
    source: { $ne: 'CANCELLATION_REFUND' },
    status: 'ACTIVE',
  });

  let totalRevoked = 0;
  for (const rec of activeRecords) {
    const available = rec.points - (rec.redeemedPoints || 0);
    if (available > 0) {
      totalRevoked += available;
    }
    rec.status = 'REVOKED';
    rec.remarks = reason || 'Booking/Order Cancelled - Points Revoked';
    await rec.save();
  }

  if (totalRevoked > 0) {
    await CreditPoint.create({
      userId,
      points: -totalRevoked,
      amount: -creditsToInr(totalRevoked),
      source: 'CANCELLATION_POINTS_REVOKED',
      sourceId,
      bookingId: sourceId,
      onModel: 'Booking',
      remarks: reason || `Revoked ${totalRevoked} earned points due to cancellation/refund`,
      status: 'REVOKED',
    });
  }

  await Booking.updateOne({ _id: sourceId }, { $set: { points_earned: 0 } }).catch(() => {});
};

module.exports = {
  getBookingEligibleCashSpend,
  awardBookingCompletionCredits,
  awardFoodOrderCompletionCredits,
  revokeEarnedCredits,
  BOOKING_REWARD_SOURCES,
  FOOD_ORDER_REWARD_SOURCE,
};
