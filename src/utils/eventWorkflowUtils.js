const { calculateEventPrice } = require('../services/eventPricingService');
const { notifyUserJoinedEvent } = require('../helper/eventEmailHelper');
const logger = require('../utils/logger');

const toPaise = (value) => Math.round(Number(value || 0) * 100);

const assertEventPricingIntegrity = (event, transaction, bookedSeats) => {
  const expectedPricing = calculateEventPrice(event, bookedSeats, {
    couponCode: transaction?.metadata?.couponCode || '',
  });

  if (toPaise(expectedPricing.amount) !== toPaise(transaction?.amount)) {
    throw new Error('Pricing changed for this event. Please start checkout again.');
  }

  // Validate transaction pricing snapshot if available.
  const snapshotSubtotal = transaction?.metadata?.subtotal;
  if (
    snapshotSubtotal !== undefined &&
    toPaise(expectedPricing.subtotal) !== toPaise(snapshotSubtotal)
  ) {
    throw new Error('Pricing snapshot mismatch. Please start checkout again.');
  }

  const snapshotSeatPrice = transaction?.metadata?.seatPrice;
  if (
    snapshotSeatPrice !== undefined &&
    toPaise(expectedPricing.seatPrice) !== toPaise(snapshotSeatPrice)
  ) {
    throw new Error('Seat pricing changed. Please start checkout again.');
  }

  const snapshotCouponDiscount = transaction?.metadata?.couponDiscount;
  if (
    snapshotCouponDiscount !== undefined &&
    toPaise(expectedPricing.couponDiscount || 0) !== toPaise(snapshotCouponDiscount)
  ) {
    throw new Error('Coupon discount changed. Please start checkout again.');
  }
};

const maybeNotifyEventJoin = (result, userId) => {
  if (!result?.success) {
    return;
  }

  const isExpectedMessage =
    result?.message === 'Event registration completed successfully' ||
    result?.message === 'Registered successfully';

  if (!isExpectedMessage) {
    logger.warn(
      `[EVENT_EMAIL] Skipping join email — unexpected message: "${result?.message}" | userId: ${userId}`,
    );
    return;
  }

  if (!result?.data?.registration) {
    logger.warn(
      `[EVENT_EMAIL] Skipping join email — result.data.registration is missing | userId: ${userId} | message: "${result?.message}" | dataKeys: ${Object.keys(result?.data || {}).join(',')}`,
    );
    return;
  }

  if (!userId) {
    logger.warn('[EVENT_EMAIL] Skipping join email — userId is missing');
    return;
  }

  const reg = result.data.registration;
  const eid = reg.eventId?._id ?? reg.eventId;

  notifyUserJoinedEvent(eid, userId, reg.bookedSeats || 1).catch((err) => {
    logger.error(
      `[EVENT_EMAIL] Failed to send join email | userId: ${userId} | eventId: ${eid} | error: ${err.message}`,
    );
  });
};

module.exports = {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
};
