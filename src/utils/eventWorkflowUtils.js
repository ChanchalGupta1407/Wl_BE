const { calculateEventPrice } = require('../services/eventPricingService');
const { notifyUserJoinedEvent } = require('../helper/eventEmailHelper');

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
  if (
    result?.success &&
    (result?.message === 'Event registration completed successfully' ||
      result?.message === 'Registered successfully') &&
    result?.data?.registration &&
    userId
  ) {
    const reg = result.data.registration;
    const eid = reg.eventId?._id ?? reg.eventId;
    void notifyUserJoinedEvent(eid, userId, reg.bookedSeats || 1);
  }
};

module.exports = {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
};
