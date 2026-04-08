const normalizeBookedSeats = (bookedSeats) => {
  const parsedSeats = Number(bookedSeats);
  if (!Number.isFinite(parsedSeats) || parsedSeats < 1) {
    throw new Error('bookedSeats must be a positive number');
  }
  return parsedSeats;
};

const normalizeCouponCode = (couponCode) => String(couponCode || '').trim().toUpperCase();

const parseDateOnly = (value) => {
  if (!value) return null;
  const normalizedValue = String(value).trim();
  const dateOnlyMatch = normalizedValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    const date = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      23,
      59,
      59,
      999,
    );
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(normalizedValue);
  return Number.isNaN(date.getTime()) ? null : date;
};

const getGroupSeatPrice = (event, normalizedBookedSeats) => {
  const baseSeatPrice = Number(event.price || 0);
  const offers = Array.isArray(event.groupingOffers) ? event.groupingOffers : [];
  const applicableOffer = offers
    .filter((offer) => normalizedBookedSeats >= Number(offer.people || 0))
    .sort((a, b) => Number(b.people || 0) - Number(a.people || 0))[0];

  if (!applicableOffer) {
    return { seatPrice: baseSeatPrice, groupOfferPeople: null };
  }

  return {
    seatPrice: Number(applicableOffer.price || 0),
    groupOfferPeople: Number(applicableOffer.people || 0),
  };
};

const applyEventCoupon = (event, subtotal, couponCode) => {
  const normalizedCouponCode = normalizeCouponCode(couponCode);
  if (!normalizedCouponCode || subtotal <= 0) {
    return { couponCode: '', couponDiscount: 0 };
  }

  const coupons = Array.isArray(event.coupons) ? event.coupons : [];
  const coupon = coupons.find(
    (item) =>
      Boolean(item?.isActive) &&
      String(item?.code || '').trim().toUpperCase() === normalizedCouponCode,
  );

  if (!coupon) {
    throw new Error('Invalid or inactive coupon code');
  }

  const expiryDate = parseDateOnly(coupon.expiryDate);
  if (expiryDate && expiryDate.getTime() < Date.now()) {
    throw new Error('Coupon has expired');
  }

  let couponDiscount = 0;
  if (coupon.discountType === 'Percentage') {
    couponDiscount = Math.round((subtotal * Number(coupon.discountValue || 0)) / 100);
  } else {
    couponDiscount = Number(coupon.discountValue || 0);
  }

  return {
    couponCode: normalizedCouponCode,
    couponDiscount: Math.min(subtotal, Math.max(0, couponDiscount)),
  };
};

const calculateEventPrice = (event, bookedSeats, options = {}) => {
  if (!event) {
    throw new Error('Event not found');
  }

  const normalizedBookedSeats = normalizeBookedSeats(bookedSeats);
  const pricingType = String(event.pricingType || 'Free');

  if (pricingType !== 'Paid') {
    return {
      bookedSeats: normalizedBookedSeats,
      seatPrice: 0,
      subtotal: 0,
      couponCode: '',
      couponDiscount: 0,
      amount: 0,
      groupOfferPeople: null,
    };
  }

  const { couponCode = '' } = options;
  const groupPricing = getGroupSeatPrice(event, normalizedBookedSeats);
  const subtotal = Math.max(0, groupPricing.seatPrice * normalizedBookedSeats);
  const coupon = applyEventCoupon(event, subtotal, couponCode);
  const amount = Math.max(0, subtotal - coupon.couponDiscount);

  return {
    bookedSeats: normalizedBookedSeats,
    seatPrice: groupPricing.seatPrice,
    subtotal,
    couponCode: coupon.couponCode,
    couponDiscount: coupon.couponDiscount,
    amount,
    groupOfferPeople: groupPricing.groupOfferPeople,
  };
};

module.exports = {
  calculateEventPrice,
  normalizeBookedSeats,
};
