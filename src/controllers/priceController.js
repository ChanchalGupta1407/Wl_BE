const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const Entity = require('../models/entity');
const Subscription = require('../models/activeSubscription');
const User = require('../models/user');

const getPrice = (entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time) => {
  let price = 0;
  const getDayOfWeek = (date) => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date(date).getDay()];
  };

  const calculateOpenHours = (start, end, open, close) => {
    const openTime = new Date(`1970-01-01T${open}`);
    const closeTime = new Date(`1970-01-01T${close}`);
    const bookingStartTime = new Date(`1970-01-01T${start}`);
    const bookingEndTime = new Date(`1970-01-01T${end}`);

    const effectiveStartTime = new Date(Math.max(openTime, bookingStartTime));
    const effectiveEndTime = new Date(Math.min(closeTime, bookingEndTime));

    if (effectiveEndTime <= effectiveStartTime) {
      return 0;
    }

    return (effectiveEndTime - effectiveStartTime) / (1000 * 60 * 60);
  };

  if (bookingType === 'weekly' || bookingType === 'monthly') {
    let totalOpenHours = 0;
    const currentDate = new Date(booking_start_date);
    const endDate = new Date(booking_end_date);

    while (currentDate <= endDate) {
      const dayOfWeek = getDayOfWeek(currentDate);
      const availability = entity.weeklyAvailability.get(dayOfWeek);

      if (availability && availability.status === 'Open') {
        totalOpenHours += calculateOpenHours(booking_start_time, booking_end_time, availability.open, availability.close);
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    price = entity.pricePerHour * totalOpenHours;
  } else {
    const dayOfWeek = getDayOfWeek(booking_start_date);
    const availability = entity.weeklyAvailability.get(dayOfWeek);
    if (availability && availability.status === 'Open') {
      const openHours = calculateOpenHours(booking_start_time, booking_end_time, availability.open, availability.close);
      price = entity.pricePerHour * openHours;
    }
  }
  return price;
};

exports.calculateBookingPrice = asyncErrorHandler(async (req, res) => {
  const { entityId, bookingType, duration, userId, isExtension, booking_start_date, booking_end_date, booking_start_time, booking_end_time } = req.body;

  if (!entityId || !bookingType || !duration || !userId) {
    return error(res, 400, 'Missing required fields: entityId, bookingType, duration, userId');
  }

  const entity = await Entity.findById(entityId);
  if (!entity) {
    return error(res, 404, 'Entity not found');
  }

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  let payableAmount;

  if (isExtension) {
    const pricePerHour = entity.pricePerHour || 150;
    const ratio = pricePerHour / 150;
    payableAmount = Math.round(duration * 49 * ratio);
  } else {
    payableAmount = getPrice(entity, bookingType, duration, booking_start_date, booking_end_date, booking_start_time, booking_end_time);
  }

  const subscription = await Subscription.findOne({
    user: userId,
    status: 'active',
  });

  if (subscription) {
    const plan = subscription.plan;
    const coverage = plan.coverage.find(c => c.entityType === entity.entity_type);
    if (coverage) {
      const discount = (payableAmount * coverage.discountPercentage) / 100;
      payableAmount -= discount;
    }
  }

  success(res, 200, 'Price calculated successfully', { payableAmount });
});
