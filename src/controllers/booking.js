const mongoose = require('mongoose');
const {
  createBookingNotification,
  notifyBookingStatusChange,
} = require('../helper/notificationHelper');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const Booking = require('../models/booking');
const ActiveSubscription = require('../models/activeSubscription');
const Entity = require('../models/entity');
const User = require('../models/user');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
const PromoCode = require('../models/promoCodes');
const Feedback = require('../models/feedback');
const dotenv = require('dotenv');
dotenv.config();
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, checkRole } = require('../utils/validationHelpers');
const ErrorHandler = require('../utils/errorHandler');
const razorpayService = require('../services/razorpayService');
const { getRefundPercentage, getCreditRefundAmount } = require('../config/refundPolicy');
const PaymentTransaction = require('../models/paymentTransaction');
const { calculateFinalBookingPrice } = require('../services/pricingService');

/**
 * @description Creates a new booking for a professional user. It includes comprehensive validation for booking type, dates, times, and payment.
 * It also handles credit point allocation and sends notifications to the entity owner.
 * @route POST /api/bookings
 * @param {object} req - The request object containing booking details.
 * @param {object} res - The response object.
 */
const updateExpiredBookings = async (filter = {}) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const query = {
    ...filter,
    booking_status: 'CONFIRMED',
    $or: [
      { booking_end_date: { $lt: today } },
      {
        booking_end_date: today,
        booking_end_minutes: { $lt: currentMinutes },
      },
    ],
  };

  await Booking.updateMany(query, { booking_status: 'COMPLETED' });
};

exports.addBooking = asyncErrorHandler(async function (req, res) {
  const user = req.user;

  // PROFESSIONAL ROLE ONLY
  if (!checkRole(user.role, ['professional'])) {
    return error(res, 403, 'Only professionals are allowed to create bookings');
  }

  const {
    user_id,
    entity_id,
    booking_type,
    booking_name,
    booking_start_date,
    booking_end_date,
    booking_start_time,
    booking_end_time,
    table_no,
    no_of_guests,
    booking_purpose,
    payment_id,
    total_price: original_total_price, // Rename to avoid conflict
    payment_status,
    points_redeemed = 0, // New field
    paid_amount, // New field
    durationType, // Add durationType here
    promo_code, // New field for promo code
  } = req.body;



  // Validate booking_type
  if (!['Weekly', 'Day', 'Monthly'].includes(booking_type)) {
    return error(res, 400, 'booking_type must be Weekly, Day, or Monthly');
  }

  // Find entity and enforce Individual booking policy
  const entity = await Entity.findById(entity_id);
  if (!entity) return error(res, 404, 'Entity not found');

  if (booking_name === 'Individual' && !entity.allowIndividualBooking) {
    return error(res, 400, 'This entity does not allow individual bookings');
  }

  // Parse dates (accept YYYY-MM-DD)
  const startDate = new Date(booking_start_date);
  const endDate = new Date(booking_end_date);
  if (isNaN(startDate) || isNaN(endDate)) {
    return error(res, 400, 'Invalid date format (YYYY-MM-DD)');
  }

  const toDateOnly = (d) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

  const start = toDateOnly(startDate);
  const end = toDateOnly(endDate);

  if (end < start) {
    return error(res, 400, 'End date must be after or equal to start date');
  }

  const diffDays = Math.round((end - start) / (24 * 60 * 60 * 1000)) + 1;
  if (booking_type === 'Weekly' && diffDays !== 7) {
    return error(res, 400, 'Weekly booking must be exactly 7 days');
  }
  if (booking_type === 'Day' && diffDays >= 7) {
    return error(res, 400, 'Day booking must be less than 7 days');
  }
  // Validate time format HH:MM (24-hour)
  const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

  if (!timeRegex.test(booking_start_time) || !timeRegex.test(booking_end_time)) {
    return error(res, 400, 'Time must be in HH:MM (24-hour) format');
  }

  const toMinutes = (time) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };
  const startMin = toMinutes(booking_start_time);
  let endMin = toMinutes(booking_end_time);

  // If time crosses midnight on a single day booking
  if (endMin <= startMin && booking_type === 'Day') {
    endMin += 24 * 60;
  }

  const durationHours = (endMin - startMin) / 60;

  let finalAmount = paid_amount;
  let finalPaymentStatus = payment_status;
  let finalPaymentId = payment_id;

  // Construct precise booking windows incorporating any midnight rollover
  const bookingStartFull = new Date(start.getTime() + startMin * 60000);
  const bookingEndFull = new Date(start.getTime() + endMin * 60000);

  const now = new Date();
  const CUTOFF_MINUTES = 15;

  const cutoffTime = new Date(bookingStartFull.getTime() - CUTOFF_MINUTES * 60 * 1000);

  if (now >= cutoffTime) {
    return error(res, 400, 'Booking must be made at least 15 minutes before the start time');
  }

  // Calculate Price & Check Subscription via PricingService
  const pricingResult = await calculateFinalBookingPrice(
    user_id,
    booking_type,
    bookingStartFull,
    bookingEndFull,
    durationHours,
    no_of_guests
  );

  finalAmount = pricingResult.finalAmount;
  activeSub = pricingResult.activeSubscription;

  // Handle multi-day 'Day' bookings
  if (booking_type === 'Day' && diffDays > 1) {
    finalAmount = finalAmount * diffDays;
  }

  // Update Payment Status if fully covered by subscription
  if (pricingResult.paymentStatus === 'PAID') {
    finalPaymentStatus = 'PAID';
    finalPaymentId = pricingResult.paymentId;
  }

  // Calculate standard total price (for reference or points)
  let totalPrice = 0;
  let pointsToEarn = 0;

  if (booking_type === 'Day') {
    // pricingResult.basePrice is for one day duration
    totalPrice = pricingResult.basePrice * diffDays;
    pointsToEarn = totalPrice;
  } else if (booking_type === 'Weekly') {
    totalPrice = 1250;
    pointsToEarn = 450;
  } else if (booking_type === 'Monthly') {
    totalPrice = 4500;
    pointsToEarn = 1250;
  }

  if (endMin <= startMin) {
    return error(res, 400, 'booking_end_time must be after booking_start_time');
  }

  // Validate Razorpay payment ID format
  const razorpayPaymentIdRegex = /^pay_[a-zA-Z0-9]{14}$/;
  if (finalAmount > 0 && !razorpayPaymentIdRegex.test(finalPaymentId)) {
    return error(
      res,
      400,
      'Invalid payment ID format. Please provide a valid Razorpay payment ID.',
    );
  }

  const selectedTables = Array.isArray(table_no) ? table_no : [table_no];
  const conflictingBooking = await Booking.findOne({
    entity_id,
    booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
    table_no: { $in: selectedTables },
    booking_start_date: { $lte: end },
    booking_end_date: { $gte: start },
    booking_start_minutes: { $lt: endMin },
    booking_end_minutes: { $gt: startMin },
  });

  if (conflictingBooking) {
    return error(
      res,
      409,
      'Selected table is already booked for this time slot'
    );
  }

  // --- Promo Code Logic Start ---
  let appliedPromo = null;
  let promoDiscountAmount = 0;

  if (promo_code) {
    // Find promo code
    const promoQuery = {
      code: String(promo_code).toUpperCase().trim(),
      is_active: true,
    };

    // Check global first, then entity-specific
    appliedPromo = await PromoCode.findOne({ ...promoQuery, is_global: true });
    if (!appliedPromo) {
      appliedPromo = await PromoCode.findOne({ ...promoQuery, entity_id, is_global: false });
    }

    if (!appliedPromo) {
      return error(res, 404, 'Promo code not found or invalid');
    }

    // Validate basics
    if (!appliedPromo.apply_to_bookings) {
      return error(res, 400, 'Promo code not applicable to bookings');
    }
    if (appliedPromo.valid_until && appliedPromo.valid_until < new Date()) {
      return error(res, 400, 'Promo code expired');
    }
    if (appliedPromo.max_uses > 0 && appliedPromo.current_uses >= appliedPromo.max_uses) {
      return error(res, 400, 'Promo code usage limit reached');
    }

    // Special config checks
    if (appliedPromo.special_promo_config?.is_special) {
      if (user.role !== 'professional') {
        return error(res, 403, 'Promo code only for professionals');
      }
      if (activeSub) {
        // Note: activeSub was derived earlier. If they have a sub that covers this,
        // usually price is 0 anyway, but logic says "no stacking".
        return error(res, 400, 'Cannot combine promo code with active subscription');
      }

      if (appliedPromo.special_promo_config.one_time_per_user) {
        const hasUsed = appliedPromo.used_by_users.some(
          (u) => u.user_id.toString() === user_id.toString()
        );
        if (hasUsed) {
          return error(res, 400, 'You have already used this promo code');
        }
      }
    }

    // Calculate/Verify Price (Optional safety check - assuming FE sent correct total_price,
    // but good to rectify finalAmount if needed).
    // For now, we trust FE slightly but let's record the usage.

    // We update usage LATER inside the transaction or right before save?
    // Mongoose transaction support for embedded arrays might be tricky if main doc is not in transaction?
    // PromoCode is a separate doc. We should include it in transaction if possible.
  }
  // --- Promo Code Logic End ---

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // If promo applied, update it
    if (appliedPromo) {
      appliedPromo.current_uses += 1;
      if (appliedPromo.special_promo_config?.one_time_per_user) {
        appliedPromo.used_by_users.push({
          user_id,
          used_at: new Date(),
          // booking_id will be available after save? No, we need it now or update later.
          // We can generate ID or just leave booking_id null for now, OR update it after.
          // Better: push now, we don't strictly need booking_id for the check, just user_id.
          // We can assume new Booking ID.
        });
      }
      await appliedPromo.save({ session });
    }

    const newBooking = new Booking({
      user_id,
      entity_id,
      booking_type,
      booking_name,
      durationType,
      booking_start_date: start,
      booking_end_date: end,
      booking_start_time,
      booking_end_time,
      booking_start_minutes: startMin,
      booking_end_minutes: endMin,
      table_no: selectedTables,
      no_of_guests,
      booking_purpose,
      booking_status: 'CONFIRMED',
      original_amount: original_total_price,
      total_price: finalAmount,
      points_redeemed,
      extra_price: 0,
      extended_hours: 0,
      payment_status: finalPaymentStatus,
      payment_id: finalPaymentId,
      payment_timestamp: new Date(),
      promo_code: appliedPromo ? appliedPromo.code : null,
      promo_code_id: appliedPromo ? appliedPromo._id : null,
    });

    if (appliedPromo && appliedPromo.special_promo_config?.one_time_per_user) {
      // Update the used_by_users entry with actual booking ID if we want strict linking
      // But we just pushed to array.
      // To be precise, we can find the element we just pushed?
      // Or simpler: just let it track user_id.
      // If we really want booking_id in promo usage, we'd need to do it after creation or assign _id manually.
      // Let's stick to user_id tracking for now which is the core requirement.
    }

    await newBooking.save({ session });

    if (finalAmount > 0) {
      await CreditPoint.create(
        [
          {
            userId: user_id,
            bookingId: newBooking._id,
            source: 'BOOKING',
            sourceId: newBooking._id,
            onModel: 'Booking',
            amount: finalAmount,
            points: Math.floor(finalAmount),
            status: 'ACTIVE',
          },
        ],
        { session }
      );
    }

    await session.commitTransaction();
    session.endSession();

    const entityOwner = await Entity.findById(entity_id)
      .select('owner name business_name')
      .populate('owner');

    if (entityOwner?.owner) {
      // Fetch customer name for the email
      const customer = await User.findById(user_id).select('name').lean();

      const bookingDateFormatted = new Date(start).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
      });
      const bookingTimeStr = `${booking_start_time} - ${booking_end_time}`;

      await createBookingNotification(
        newBooking.user_id,
        entityOwner.owner._id,
        newBooking._id,
        {
          customerName: customer?.name || 'Customer',
          ownerName: entityOwner.owner.name || 'Owner',
          entityName: entityOwner.business_name || entityOwner.name || 'Workspace',
          bookingDate: bookingDateFormatted,
          bookingTime: bookingTimeStr,
          guests: no_of_guests || 1,
          bookingType: booking_type,
          amount: finalAmount,
        }
      );
    }

    return success(res, 201, 'Booking created successfully', {
      data: newBooking,
    });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});
/**
 * @description Retrieves a single booking by its unique ID.
 * @route GET /api/bookings/:bookingId
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.getBookingById = asyncErrorHandler(async function (req, res) {
  const bookingId = req.params.bookingId;

  const booking = await Booking.findById(bookingId)
    .populate('user_id', 'name email contact_no')
    .populate('entity_id', 'name address');

  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  success(res, 200, 'Booking fetched successfully', { body: booking });
});
/**
 * @description Retrieves all bookings with filtering and pagination options. This API is typically for administrative use.
 * @route GET /api/bookings/all
 * @param {object} req - The request object containing query parameters for filtering (userId, entityId, status, startDate, endDate) and pagination (page, limit).
 * @param {object} res - The response object.
 */
exports.getAllBookings = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, userId, entityId, status, startDate, endDate } = req.query;

  // Auto-complete expired bookings before fetching
  await updateExpiredBookings(userId ? { user_id: userId } : {});

  let query = {};
  if (userId) {
    query.user_id = userId;
  }
  if (entityId) {
    query.entity_id = entityId;
  }
  if (status) {
    query.booking_status = status;
  }
  if (startDate || endDate) {
    query.booking_start_date = {};
    if (startDate) {
      query.booking_start_date.$gte = new Date(startDate);
    }
    if (endDate) {
      query.booking_end_date = {};
      query.booking_end_date.$lte = new Date(endDate);
    }
  }

  const skip = (page - 1) * limit;

  const bookings = await Booking.find(query)
    .populate('user_id', 'name email')
    .populate('entity_id', 'name')
    .sort({ booking_start_date: -1 })
    .skip(skip)
    .limit(limit)
    .exec();

  const totalBookings = await Booking.countDocuments(query);

  success(res, 200, 'Successfully fetched all bookings', {
    currentPage: page,
    totalPages: Math.ceil(totalBookings / limit),
    totalBookings,
    data: bookings,
  });
});
/**
 * @description Updates the status of a booking (e.g., 'Pending', 'Confirmed', 'Cancelled', 'Completed'). This is an administrative action.
 * @route PUT /api/bookings/:bookingId/status
 * @param {object} req - The request object containing the booking ID in params and the new status in body.
 * @param {object} res - The response object.
 */
exports.updateBookingStatus = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { status } = req.body;

  if (!status || !['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED'].includes(status)) {
    return error(res, 400, 'Invalid status provided.');
  }

  const booking = await Booking.findByIdAndUpdate(bookingId, { status }, { new: true })
    .populate('user_id', 'name email')
    .populate('entity_id', 'name');

  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  success(res, 200, `Booking status updated to ${status} successfully`, {
    data: booking,
  });
});
/**
 * @description Deletes a booking by its ID. This is an administrative action.
 * @route DELETE /api/bookings/:bookingId
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.deleteBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;

  const booking = await Booking.findByIdAndDelete(bookingId);

  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  success(res, 200, 'Booking deleted successfully');
});
/**
 * @description Retrieves all bookings for a specific user, with role-based access control.
 * Users can only view their own bookings, while entity managers can view bookings for their associated entity.
 * @route GET /api/bookings/user/:userId
 * @param {object} req - The request object containing the user ID in params.
 * @param {object} res - The response object.
 */
exports.getBookingByUser = asyncErrorHandler(async function (req, res) {
  const { userId } = req.params;

  // Auto-complete expired bookings for this user
  await updateExpiredBookings({ user_id: userId });

  const { status } = req.query; // Get status from query parameters
  let filter = {};

  if (['user', 'professional'].includes(req.user.role)) {
    filter.user_id = userId;
  } else if (checkRole(req.user.role, ['entity', 'entity_manager'])) {
    filter.entity_id = req.user.entity_id;

    if (userId) {
      filter.user_id = userId;
    }
  } else {
    return error(res, 403, 'Access denied');
  }

  if (status) {
    filter.booking_status = status.toUpperCase(); // Apply status filter, convert to uppercase to match enum
  }

  const userBookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate({
      path: 'entity_id',
      select: 'name address weeklyAvailability pricePerHour',
      populate: {
        path: 'address',
        select: 'formattedAddress',
      },
    })
    .sort({ booking_start_date: 1, booking_start_time: 1 });

  const bookingsWithFeedback = await Promise.all(
    userBookings.map(async (booking) => {
      const bObj = booking.toObject();
      if (bObj.booking_status === 'COMPLETED') {
        const feedbackExists = await Feedback.exists({ bookingId: bObj._id });
        bObj.hasFeedback = !!feedbackExists;
      }
      return bObj;
    })
  );

  success(res, 200, "User's bookings fetched", { data: bookingsWithFeedback });
});
/**
 * @description Retrieves bookings for a user, categorized as 'upcoming' or 'previous', with pagination and role-based access control.
 * @route GET /api/bookings/user/:userId/type
 * @param {object} req - The request object containing the user ID in params and optional 'type', 'limit', 'page' query parameters.
 * @param {object} res - The response object.
 */
exports.getBookingsByType = asyncErrorHandler(async function (req, res) {
  const { userId } = req.params;

  // Auto-complete expired bookings for this user
  await updateExpiredBookings({ user_id: userId });

  const { type = 'upcoming', limit = 10, page = 1 } = req.query;

  const currentDate = new Date();
  const today = new Date(
    Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth(), currentDate.getUTCDate()),
  );

  let filter = {};

  // Type filter
  if (type === 'previous') {
    filter.booking_end_date = { $lt: today };
  }
  else if (type === 'active') {
    // booking is happening today
    filter.booking_start_date = { $lte: today };
    filter.booking_end_date = { $gte: today };
  }
  else if (type === 'upcoming') {
    // booking starts after today
    filter.booking_start_date = { $gt: today };
  }
  else {
    return error(res, 400, "Invalid type. Use 'previous', 'active' or 'upcoming'.");
  }
  // Role-based access
  if (checkRole(req.user.role, ['user', 'professional'])) {
    if (String(userId) !== String(req.user.user_id)) {
      return error(res, 403, 'Access denied');
    }
    filter.user_id = req.user.user_id;
  } else if (checkRole(req.user.role, ['entity', 'entity_manager'])) {
    filter.entity_id = req.user.entity_id;
  }

  const sortOption =
    type === 'previous'
      ? { booking_start_date: -1, booking_start_time: -1 }
      : { booking_start_date: 1, booking_start_time: 1 };

  const bookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate('entity_id', 'name address weeklyAvailability pricePerHour')
    .limit(parseInt(limit))
    .skip((page - 1) * limit)
    .sort(sortOption);

  const totalBookings = await Booking.countDocuments(filter);

  const bookingsWithFeedback = await Promise.all(
    bookings.map(async (booking) => {
      const bObj = booking.toObject();
      if (bObj.booking_status === 'COMPLETED') {
        const feedbackExists = await Feedback.exists({ bookingId: bObj._id });
        bObj.hasFeedback = !!feedbackExists;
      }
      return bObj;
    })
  );

  success(res, 200, bookingsWithFeedback.length ? `Fetched ${type} bookings` : 'No record found', {
    data: bookingsWithFeedback,
    totalPages: Math.ceil(totalBookings / limit),
    currentPage: parseInt(page),
  });
});
/**
 * @description Filters bookings for an entity based on a specified date range, time range, and status.
 * This API is accessible only by entity managers or roles associated with an entity.
 * @route GET /api/bookings/filter
 * @param {object} req - The request object containing query parameters for filtering (booking_start_date, booking_end_date, fromTime, toTime, status).
 * @param {object} res - The response object.
 */
exports.filterBookings = asyncErrorHandler(async (req, res) => {
  const { booking_start_date, booking_end_date, fromTime, toTime, status } = req.query;
  const user = req.user;
  if (!checkRole(user?.role, ['entity', 'entity_manager'])) {
    return error(res, 403, 'Access denied');
  }

  let filter = { entity_id: user.entity_id };
  if (booking_start_date || booking_end_date) {
    const filterStartDate = booking_start_date ? new Date(booking_start_date) : null;
    const filterEndDate = booking_end_date ? new Date(booking_end_date) : null;
    if (filterStartDate && filterEndDate && filterStartDate > filterEndDate) {
      return error(res, 400, 'Start date cannot be after end date');
    }
    const dateFilter = {};

    if (filterStartDate && filterEndDate) {
      const filterEndOfDay = new Date(filterEndDate);
      filterEndOfDay.setHours(23, 59, 59, 999);
      dateFilter.$and = [
        { booking_start_date: { $lte: filterEndOfDay } },
        { booking_end_date: { $gte: filterStartDate } },
      ];
    } else if (filterStartDate) {
      dateFilter.booking_end_date = { $gte: filterStartDate };
    } else if (filterEndDate) {
      const filterEndOfDay = new Date(filterEndDate);
      filterEndOfDay.setHours(23, 59, 59, 999);
      dateFilter.booking_start_date = { $lte: filterEndOfDay };
    }
    filter = { ...filter, ...dateFilter };
  }
  if (fromTime && toTime) {
    if (fromTime === toTime) {
      filter.$or = [{ booking_start_time: fromTime }, { booking_end_time: toTime }];
    } else {
      // overlapping time slots
      if (!filter.$and) filter.$and = [];
      filter.$and.push(
        { booking_start_time: { $lt: toTime } },
        { booking_end_time: { $gt: fromTime } },
      );
    }
  }
  if (status) {
    filter.booking_status = status;
  }
  const bookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate('entity_id', 'name address')
    .populate('table_no', 'table_no occupancy isAvailable')
    .sort({ booking_start_date: -1, booking_start_time: -1 });

  success(
    res,
    200,
    bookings.length > 0 ? 'Filtered bookings fetched successfully' : 'No bookings found',
    {
      data: bookings,
      count: bookings.length,
    },
  );
}); /**
 * @description Updates the status of a booking and can also handle extending booking hours and calculating extra charges.
 * This is typically used for real-time updates by entity managers.
 * @route PUT /api/bookings/:bookingId/update-status
 * @param {object} req - The request object containing the booking ID in params and the new status and optional extendedHours in body.
 * @param {object} res - The response object.
 */
exports.updateBookingStatus = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { status, extendedHours } = req.body;

  const booking = await Booking.findById(bookingId).populate('user_id').populate('entity_id');
  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  // Store old status for comparison
  const oldStatus = booking.booking_status;

  // Update booking status
  booking.booking_status = status;
  let extraPrice = 0;
  if (extendedHours && status === 'CONFIRMED') {
    const hourlyPrice = booking.entity_id.price_per_hour || 150;
    extraPrice = hourlyPrice * extendedHours;

    booking.extended_hours = `${extendedHours} hours`;
    booking.extra_price = extraPrice;
  }

  await booking.save();

  // Send notifications
  if (booking.user_id) {
    if (oldStatus !== status) {
      // Notify user about status change
      await createAndQueueNotification(
        booking.user_id._id,
        NOTIFICATION_TYPES.BOOKING,
        'booking_status_update_customer', // A new template might be needed for this
        {
          newStatus: status.toLowerCase(),
          bookingId: booking._id.toString(),
          entityName: booking.entity_id.name,
        },
        `Your booking at ${booking.entity_id.name} is ${status.toLowerCase()}`,
        `Your booking for ${booking.entity_id.name} has been ${status.toLowerCase()}.`,
        { bookingId: booking._id.toString(), newStatus: status, entityName: booking.entity_id.name },
      );
    }

    if (extendedHours && status === 'CONFIRMED') {
      // Notify user about extended hours and extra charges
      await createAndQueueNotification(
        booking.user_id._id,
        NOTIFICATION_TYPES.BOOKING,
        'booking_extended_customer', // A new template might be needed for this
        {
          extendedHours: extendedHours,
          extraPrice: extraPrice,
          bookingId: booking._id.toString(),
          entityName: booking.entity_id.name,
        },
        `Your booking at ${booking.entity_id.name} has been extended`,
        `Your booking for ${booking.entity_id.name} has been extended by ${extendedHours} hours with an extra charge of ${extraPrice}.`,
        { bookingId: booking._id.toString(), extendedHours: extendedHours, extraPrice: extraPrice, entityName: booking.entity_id.name },
      );
    }
  }

  success(res, 200, 'Booking updated successfully', { booking });
});

/**
 * @description Allows a professional user to cancel their own booking.
 * Upon cancellation, associated credit points are removed, and the entity owner is notified.
 * @route PUT /api/bookings/:bookingId/cancel
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
/**
 * @description Allows ONLY working professionals to extend booking hours
 * @route PUT /api/bookings/:bookingId/extend
 * @access Professional users only
 * @param {object} req - The request object containing the booking ID in params and extendedHours, newEndDate, newEndTime in body.
 * @param {object} res - The response object.
 */
exports.extendBookingHours = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { extendedHours, newEndDate, newEndTime } = req.body;

  const hours = Number(extendedHours);

  if (!hours || hours <= 0) {
    return error(res, 400, 'extendedHours must be greater than 0');
  }

  if (!newEndDate || !newEndTime) {
    return error(res, 400, 'newEndDate and newEndTime are required');
  }

  if (!req.user) {
    return error(res, 401, 'User not found');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const booking = await Booking.findById(bookingId)
      .populate('user_id')
      .populate('entity_id')
      .session(session);

    if (!booking) {
      throw new ErrorHandler('Booking not found', 404);
    }

    if (!booking.user_id?._id) {
      throw new ErrorHandler('Booking has no associated user', 400);
    }

    // Authorization logic
    const role = req.user.role;
    const isAdmin = ['admin'].includes(role);

    const isBookingOwner =
      booking.user_id._id.toString() === req.user.user_id?.toString();

    if (!isAdmin && !isBookingOwner) {
      throw new ErrorHandler('You are not authorized to extend this booking', 403);
    }

    const status = booking.booking_status?.toUpperCase();

    if (!['CONFIRMED', 'ACTIVE'].includes(status)) {
      throw new ErrorHandler('Only active or confirmed bookings can be extended', 400);
    }

    if (!booking.entity_id) {
      throw new ErrorHandler('Booking entity not found', 400);
    }

    // Validate extension doesn't exceed workspace working hours
    const entityData = booking.entity_id;
    const bookingDay = new Date(newEndDate);
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayName = days[bookingDay.getDay()];
    const daySchedule = entityData.weeklyAvailability?.[dayName];

    if (daySchedule && daySchedule.status === 'Closed') {
      throw new ErrorHandler(`Workspace is closed on ${dayName}`, 400);
    }

    const closingTime = daySchedule?.close || entityData.closing_time;
    if (closingTime && newEndTime > closingTime) {
      throw new ErrorHandler(
        `Extended end time (${newEndTime}) exceeds workspace closing time (${closingTime})`,
        400
      );
    }

    const { paid_amount, payment_method, paymentId, points_redeemed } = req.body;
    let extraPrice = 0;
    let pointsToDeduct = Number(points_redeemed) || 0;

    // Primarily rely on the true paid_amount passed from frontend payment completion.
    if (paid_amount !== undefined && paid_amount !== null) {
      // The true cost of the extension is the cash paid PLUS the points redeemed
      extraPrice = Number(paid_amount) + pointsToDeduct;
    } else {
      // Safe fallback: check active subs properly.
      const { getActiveSubscriptionForBooking } = require('../services/pricingService');
      const startMin = booking.booking_start_minutes || (Number(booking.booking_start_time.split(':')[0]) * 60 + Number(booking.booking_start_time.split(':')[1]));
      const newEndMin = Number(newEndTime.split(':')[0]) * 60 + Number(newEndTime.split(':')[1]);

      const sDate = new Date(Date.UTC(booking.booking_start_date.getUTCFullYear(), booking.booking_start_date.getUTCMonth(), booking.booking_start_date.getUTCDate()));
      const eDate = new Date(Date.UTC(new Date(newEndDate).getUTCFullYear(), new Date(newEndDate).getUTCMonth(), new Date(newEndDate).getUTCDate()));
      const bookingStartFull = new Date(sDate.getTime() + startMin * 60000);
      const bookingEndFull = new Date(eDate.getTime() + newEndMin * 60000);

      const activeSub = await getActiveSubscriptionForBooking(booking.user_id._id, bookingStartFull, bookingEndFull);
      const pricePerHour = entityData.pricePerHour || 150;
      const extensionBasePrice = Math.round(hours * 49 * (pricePerHour / 150));

      if (activeSub && activeSub.plan) {
        if (['week', 'month', 'year'].includes(activeSub.plan.period)) {
          extraPrice = 0;
        } else if (activeSub.plan.period === 'day' || activeSub.plan.name.toLowerCase().includes('day pass')) {
          extraPrice = hours * 49; // Simple diff approximation 
        } else {
          extraPrice = extensionBasePrice;
        }
      } else {
        extraPrice = extensionBasePrice;
      }
    }

    booking.booking_end_date = new Date(newEndDate);
    booking.booking_end_time = newEndTime;

    // Safely update booking_end_minutes for table availability calculations
    const [eh, em] = newEndTime.split(':').map(Number);
    let revisedEndMin = eh * 60 + em;
    if (revisedEndMin <= (booking.booking_start_minutes || 0) && booking.booking_type === 'Day') {
      revisedEndMin += 24 * 60;
    }
    booking.booking_end_minutes = revisedEndMin;

    booking.extended_hours = (booking.extended_hours || 0) + hours;
    booking.extra_price = (booking.extra_price || 0) + extraPrice;
    booking.total_price = (booking.total_price || 0) + extraPrice;

    if (payment_method) {
      if (payment_method === 'CREDIT_ONLY') booking.payment_status = 'paid_with_credits';
      else if (payment_method === 'SUBSCRIPTION') booking.payment_status = 'waiver_by_subscription';
      else if (payment_method === 'RAZORPAY') booking.payment_status = 'PAID';
    }

    if (paymentId) {
      booking.payment_id = paymentId;
    }

    // audit trail
    booking.extended_by = {
      user: req.user.user_id,
      role: req.user.role,
    };

    if (pointsToDeduct > 0) {
      const userCreditBalanceResult = await CreditPoint.aggregate([
        { $match: { userId: new mongoose.Types.ObjectId(req.user.user_id), status: 'ACTIVE' } },
        { $group: { _id: null, totalPoints: { $sum: '$points' } } },
      ]).session(session);

      const userCreditBalance =
        userCreditBalanceResult.length > 0 ? userCreditBalanceResult[0].totalPoints : 0;

      if (userCreditBalance < pointsToDeduct) {
        throw new ErrorHandler('Insufficient credit points for redemption', 400);
      }

      await CreditPoint.create([{
        userId: booking.user_id,
        points: -pointsToDeduct,
        source: 'BOOKING_DISCOUNT',
        sourceId: booking._id,
        onModel: 'Booking',
        remarks: `Redeemed ${pointsToDeduct} points for extension`,
        status: 'ACTIVE',
      }], { session });

      booking.points_redeemed = (booking.points_redeemed || 0) + pointsToDeduct;
    }

    await booking.save({ session });

    // Create CreditPoint entry ONLY for actual monetary expenditure
    const actualPaidAmount = extraPrice - pointsToDeduct;
    if (actualPaidAmount > 0) {
      await CreditPoint.create([{
        userId: booking.user_id,
        bookingId: booking._id,
        source: 'BOOKING_EXTENSION',
        sourceId: booking._id,
        onModel: 'Booking',
        amount: actualPaidAmount,
        points: Math.floor(actualPaidAmount), // Earning points
        status: 'ACTIVE',
        remarks: `Extended booking by ${hours} hours`,
      }], { session });
    }

    await session.commitTransaction();
    session.endSession();

    return success(res, 200, 'Booking extended successfully', {
      booking,
      extendedHours: hours,
      extraPrice,
    });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    // Re-throw if it's our custom error, otherwise wrap or let middleware handle
    // Assuming asyncErrorHandler catches thrown errors
    throw err;
  }
});
exports.cancelBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { refund_type = 'credits' } = req.body; // 'payment_method' or 'credits'

  // Only professionals can cancel their own bookings
  if (!checkRole(req.user.role, ['professional'])) {
    return error(res, 403, 'Only professional users can cancel bookings');
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user_id: req.user.user_id,
  }).populate('entity_id', 'owner name');
  if (!booking) {
    return error(res, 404, 'Booking not found or not owned by this user');
  }

  if (booking.booking_status.toLowerCase() === 'cancelled') {
    return error(res, 400, 'Booking is already canceled');
  }

  // --- Calculate Refund ---
  const { refundPercentage, label: refundLabel, hoursBefore } = getRefundPercentage(
    booking.booking_start_date,
    booking.booking_start_time,
  );

  // The paid amount is total_price minus any points redeemed value
  // Note: points_redeemed is the number of points. Assuming 1 point = 1 unit currency for now.
  const paidAmount = Math.max(0, booking.total_price - (booking.points_redeemed || 0));
  const refundAmount = Math.round((paidAmount * refundPercentage) / 100);

  booking.booking_status = 'CANCELLED';
  booking.cancelled_at = new Date();
  booking.refund_percentage = refundPercentage;
  booking.refund_amount = refundAmount;
  booking.refund_type = refundAmount > 0 ? refund_type : 'none';
  booking.refund_status = refundAmount > 0 ? 'pending' : 'none';

  await booking.save();

  // --- Process Refund ---
  if (refundAmount > 0) {
    try {
      if (refund_type === 'payment_method') {
        // Refund via Razorpay — need the original payment ID
        const transaction = await PaymentTransaction.findById(booking.transactionId);
        if (transaction && transaction.paymentId && transaction.paymentId !== 'CREDIT_ONLY') {
          const refund = await razorpayService.createRefund(
            transaction.paymentId,
            refundAmount,
            { booking_id: bookingId, reason: 'Booking cancellation' },
          );
          booking.refund_id = refund.id;
          booking.refund_status = 'processed';
          await booking.save();
        } else {
          // Fallback to credits if no valid Razorpay payment found
          const fallbackCredit = getCreditRefundAmount(paidAmount);
          await CreditPoint.create({
            userId: req.user.user_id,
            points: fallbackCredit.creditAmount,
            amount: fallbackCredit.creditAmount,
            source: 'CANCELLATION_REFUND',
            sourceId: booking._id,
            onModel: 'Booking',
            remarks: `Refund of ₹${fallbackCredit.creditAmount} as credits (${fallbackCredit.label})`,
            status: 'ACTIVE',
          });
          booking.refund_type = 'credits';
          booking.refund_amount = fallbackCredit.creditAmount;
          booking.refund_status = 'processed';
          await booking.save();
        }
      } else {
        // Refund as credit points — use tiered credit amount
        const creditTier = getCreditRefundAmount(paidAmount);
        await CreditPoint.create({
          userId: req.user.user_id,
          points: creditTier.creditAmount,
          amount: creditTier.creditAmount,
          source: 'CANCELLATION_REFUND',
          sourceId: booking._id,
          onModel: 'Booking',
          remarks: `Refund of ₹${creditTier.creditAmount} as credits (${creditTier.label})`,
          status: 'ACTIVE',
        });
        booking.refund_amount = creditTier.creditAmount;
        booking.refund_status = 'processed';
        await booking.save();
      }
    } catch (refundError) {
      console.error('Error processing refund:', refundError);
      booking.refund_status = 'failed';
      await booking.save();
    }
  }

  // 1. Return redeemed points to the user
  try {
    const redeemedEntries = await CreditPoint.find({
      'redemptions.bookingId': bookingId,
    });

    for (const entry of redeemedEntries) {
      const redemptionIndex = entry.redemptions.findIndex(
        (r) => r.bookingId.toString() === bookingId.toString(),
      );
      if (redemptionIndex > -1) {
        const redeemedAmount = entry.redemptions[redemptionIndex].points;
        entry.redeemedPoints -= redeemedAmount;
        entry.redemptions.splice(redemptionIndex, 1);

        // If it was fully redeemed, set it back to ACTIVE
        if (entry.status === 'REDEEMED') {
          entry.status = 'ACTIVE';
        }
        await entry.save();
      }
    }

    // Also mark the negative transaction entry as INACTIVE instead of deleting
    await CreditPoint.updateMany(
      {
        userId: req.user.user_id,
        sourceId: bookingId,
        points: { $lt: 0 },
      },
      { $set: { status: 'INACTIVE', remarks: 'Booking Cancelled - Redemption Reverted' } }
    );
  } catch (redeemError) {
    console.error('Error returning redeemed points:', redeemError);
  }

  // 2. Mark credit points earned from this booking as INACTIVE instead of deleting
  // Use $or to match both old records (with wrong field name) and new ones
  try {
    await CreditPoint.updateMany(
      {
        userId: req.user.user_id,
        $or: [
          { bookingId: bookingId },
          { sourceId: bookingId },
        ],
        points: { $gt: 0 },
        source: { $ne: 'CANCELLATION_REFUND' }, // Don't deactivate the refund credit we just created
      },
      { $set: { status: 'INACTIVE', remarks: 'Booking Cancelled - Points Revoked' } }
    );
  } catch (creditError) {
    console.error('Error removing earned credit points:', creditError);
  }

  // 3. Update table availability
  try {
    if (booking.table_no && booking.table_no.length > 0) {
      await Table.updateMany(
        { _id: { $in: booking.table_no } },
        { $set: { isAvailable: true } }
      );
    }
  } catch (tableError) {
    console.error('Error updating table availability:', tableError);
  }

  // Notify entity owner about the cancellation
  try {
    if (booking.entity_id && booking.entity_id.owner) {
      await notifyBookingStatusChange(
        req.user.user_id,
        booking.entity_id.owner,
        bookingId,
        'CANCELLED',
      );
    }
  } catch (notificationError) {
    console.error('Error sending cancellation notification to owner:', notificationError);
  }

  // Notify the user who cancelled the booking (confirmation)
  try {
    const refundMsg = refundAmount > 0
      ? ` A refund of ₹${refundAmount} (${refundPercentage}%) will be ${refund_type === 'payment_method' ? 'returned to your payment method' : 'added as credits'}.`
      : ' No refund is applicable for this cancellation.';

    await createAndQueueNotification(
      req.user.user_id,
      NOTIFICATION_TYPES.BOOKING,
      'booking_cancelled_customer',
      {
        entityName: booking.entity_id.name,
        bookingId: booking._id.toString(),
      },
      `Your booking at ${booking.entity_id.name} has been cancelled`,
      `Your booking for ${booking.entity_id.name} has been successfully cancelled.${refundMsg}`,
      {
        bookingId: booking._id.toString(),
        status: 'CANCELLED',
        entityName: booking.entity_id.name,
        refundAmount,
        refundPercentage,
        refundType: refund_type,
      },
    );
  } catch (notificationError) {
    console.error('Error sending cancellation confirmation to user:', notificationError);
  }

  success(res, 200, 'Booking canceled successfully', {
    data: booking,
    refund: {
      amount: refundAmount,
      percentage: refundPercentage,
      type: refundAmount > 0 ? refund_type : 'none',
      status: booking.refund_status,
      policy: refundLabel,
      hoursBefore: hoursBefore,
    },
  });
});
/**
 * @description Deletes a booking by its ID. This is a hard delete and should be used with caution.
 * @route DELETE /api/bookings/:bookingId/delete
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.deleteBooking = asyncErrorHandler(async function (req, res) {
  const { bookingId } = req.params;

  const deletedBooking = await Booking.findByIdAndDelete(bookingId);

  if (!deletedBooking) {
    return error(res, 404, 'Booking not found');
  }


  success(res, 200, 'Booking deleted successfully', {
    booking: deletedBooking,
  });
});

/**
 * @description Reschedules a booking to a new time slot, maintaining the same duration.
 * @route PUT /api/bookings/:bookingId/reschedule
 * @param {object} req - The request object containing bookingId and new dates/times.
 * @param {object} res - The response object.
 */
exports.rescheduleBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const {
    booking_start_date,
    booking_end_date,
    booking_start_time,
    booking_end_time,
  } = req.body;
  const user = req.user;

  const booking = await Booking.findById(bookingId);
  if (!booking) return error(res, 404, 'Booking not found');

  if (booking.user_id.toString() !== user.user_id.toString()) {
    return error(res, 403, 'Access denied');
  }

  const status = booking.booking_status.toUpperCase();
  if (['CANCELLED', 'COMPLETED', 'REJECTED'].includes(status)) {
    return error(res, 400, 'Cannot reschedule a completed or cancelled booking');
  }

  const toMinutes = (time) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  };

  if (!booking_start_time || !booking_end_time) {
    return error(res, 400, 'Start and End time are required');
  }

  if (toMinutes(booking_end_time) <= toMinutes(booking_start_time)) {
    return error(res, 400, 'End time must be after start time');
  }

  const oldStartMin = toMinutes(booking.booking_start_time);
  const oldEndMin = toMinutes(booking.booking_end_time);
  const oldDurationMinutes = oldEndMin - oldStartMin;

  const newStartMin = toMinutes(booking_start_time);
  const newEndMin = toMinutes(booking_end_time);
  const newDurationMinutes = newEndMin - newStartMin;

  if (Math.abs(newDurationMinutes - oldDurationMinutes) > 1) {
    return error(res, 400, 'Rescheduling must maintain the original booking duration.');
  }

  const start = new Date(booking_start_date);
  const end = new Date(booking_end_date);

  // Check Availability for the EXISTING table(s)
  // Logic: exclude THIS booking from conflicts, check overlap
  const selectedTables = booking.table_no;

  const conflictingBooking = await Booking.findOne({
    _id: { $ne: bookingId },
    entity_id: booking.entity_id,
    booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
    table_no: { $in: selectedTables },
    booking_start_date: { $lte: end },
    booking_end_date: { $gte: start },
    booking_start_minutes: { $lt: newEndMin },
    booking_end_minutes: { $gt: newStartMin },
  });

  if (conflictingBooking) {
    return error(res, 409, 'The current table is not available for this time slot. Please choose another time.');
  }

  booking.booking_start_date = start;
  booking.booking_end_date = end;
  booking.booking_start_time = booking_start_time;
  booking.booking_end_time = booking_end_time;
  booking.booking_start_minutes = newStartMin;
  booking.booking_end_minutes = newEndMin;

  await booking.save();
  success(res, 200, 'Booking rescheduled successfully', { data: booking });
});
