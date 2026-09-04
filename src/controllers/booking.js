const mongoose = require('mongoose');
const {
  createBookingNotification,
  notifyBookingStatusChange,
  notifyWaiterCalled,
} = require('../helper/notificationHelper');
const { formatTimeIST, formatDateIST } = require('../utils/dateFormatters');
const { emitBookingEvent } = require('../utils/socketService');
const { createAndQueueNotification } = require('../services/notificationService');
const {
  syncBookingCancellation,
  syncBookingExtension,
  syncBookingReschedule,
} = require('../helper/agendaBookingHelper');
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
const logger = require('../utils/logger');
dotenv.config();
const { invalidateEntityCache } = require('../utils/cache');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { validateRequiredFields, checkRole } = require('../utils/validationHelpers');
const ErrorHandler = require('../utils/errorHandler');
const razorpayService = require('../services/razorpayService');
const { getRefundPercentage } = require('../config/refundPolicy');
const { restoreRedeemedCredits } = require('../helper/creditPointHelpers');
const { reverseCommissionAndDebitEntity } = require('../services/commissionReversalService');
const PaymentTransaction = require('../models/paymentTransaction');
const { calculateFinalBookingPrice } = require('../services/pricingService');
const { hasUserConsumedFirstBookingOffer } = require('../services/firstBookingService');
const {
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
  creditsToInr,
  inrToCredits,
} = require('../config/creditConfig');
const { getDaySchedule } = require('../utils/availabilityUtils');
const { validateBookingTimes } = require('../utils/bookingValidator');
const { hasPlanCapability } = require('../services/planRulesService');

/**
 * @description Creates a new booking for a professional user. It includes comprehensive validation for booking type, dates, times, and payment.
 * It also handles credit point allocation and sends notifications to the entity owner.
 * @route POST /api/bookings
 * @param {object} req - The request object containing booking details.
 * @param {object} res - The response object.
 */
const updateExpiredBookings = async (filter = {}) => {
  const now = new Date();

  const query = {
    ...filter,
    booking_status: 'CONFIRMED',
    ends_at: { $lt: now },
  };

  const expired = await Booking.find(query).select('_id');
  if (expired.length === 0) return;

  await Booking.updateMany(
    { _id: { $in: expired.map((b) => b._id) } },
    { booking_status: 'COMPLETED' },
  );

  const { awardBookingCompletionCredits } = require('../services/creditRewardService');
  for (const booking of expired) {
    await awardBookingCompletionCredits(booking._id).catch((err) =>
      logger.error(`[updateExpiredBookings] Credit award failed for ${booking._id}: ${err.message}`),
    );
  }
};

exports.addBooking = asyncErrorHandler(async function (req, res) {
  const user = req.user;

  // PROFESSIONAL ROLE ONLY
  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: addBooking | User: ${user?.user_id || 'unknown'} | Details: Initiating booking at entity ${req.body.entity_id}`,
  );
  if (!checkRole(user.role, ['professional'])) {
    return error(res, 403, 'Only professionals are allowed to create bookings');
  }

  const {
    user_id,
    entity_id,
    booking_type,
    booking_name,
    starts_at: starts_at_raw,
    ends_at: ends_at_raw,
    table_no,
    no_of_guests,
    booking_purpose,
    payment_id,
    total_price: original_total_price,
    payment_status,
    points_redeemed = 0,
    paid_amount,
    durationType,
    promo_code,
  } = req.body;

  // Validate booking_type
  if (!['Weekly', 'Day', 'Monthly'].includes(booking_type)) {
    return error(res, 400, 'booking_type must be Weekly, Day, or Monthly');
  }

  // Find entity and enforce Individual booking policy
  const entity = await Entity.findById(entity_id).populate('address');
  if (!entity) return error(res, 404, 'Entity not found');

  if (booking_name === 'Individual' && !entity.allowIndividualBooking) {
    return error(res, 400, 'This entity does not allow individual bookings');
  }

  // ─── Parse unified timestamps ───
  const startsAt = new Date(starts_at_raw);
  const endsAt = new Date(ends_at_raw);
  if (isNaN(startsAt) || isNaN(endsAt)) {
    return error(res, 400, 'Invalid starts_at or ends_at timestamp');
  }
  if (endsAt <= startsAt) {
    return error(res, 400, 'ends_at must be after starts_at');
  }

  // ─── Unified Booking Time Validation ───
  try {
    validateBookingTimes({
      bookingType: booking_type,
      startsAt,
      endsAt,
      entity: entity,
    });
  } catch (validationErr) {
    return error(res, validationErr.statusCode || 400, validationErr.message);
  }

  // Duration from timestamps
  // Duration from timestamps
  const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);

  const toDateOnly = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const startDay = toDateOnly(startsAt);
  const endDay = toDateOnly(endsAt);
  const diffDays = Math.round((endDay - startDay) / (24 * 60 * 60 * 1000)) + 1;

  let finalAmount = paid_amount;
  let finalPaymentStatus = payment_status;
  let finalPaymentId = payment_id;

  // Calculate Price & Check Subscription via PricingService
  const pricingResult = await calculateFinalBookingPrice(
    user_id,
    booking_type,
    startsAt,
    endsAt,
    durationHours,
    no_of_guests,
    entity.weeklyAvailability,
    promo_code,
    entity_id,
    entity.address?.city, // Pass the entity's city for subscription cityLock validation
  );

  if (promo_code && pricingResult.promoError) {
    return error(res, 400, pricingResult.promoError);
  }

  finalAmount = pricingResult.finalAmount;
  let activeSub = pricingResult.activeSubscription;

  // --- Tiered Venue Access Check (uses tier inheritance from planRulesService) ---
  if (entity.venueTier === 'vip') {
    if (!hasPlanCapability(activeSub?.plan, 'canAccessVipVenues')) {
      return error(
        res,
        403,
        'Your current subscription plan does not grant access to VIP venues.',
      );
    }
  } else if (entity.venueTier === 'premium') {
    if (!hasPlanCapability(activeSub?.plan, 'canAccessPremiumVenues')) {
      return error(
        res,
        403,
        'Your current subscription plan does not grant access to premium venues.',
      );
    }
  }

  // --- Mandatory Food Ordering Check ---
  const waiveFood = hasPlanCapability(activeSub?.plan, 'waiveMandatoryFood');
  const requiresFoodOrder = (entity.isFoodOrderingMandatory || Boolean(activeSub?.plan)) && !waiveFood;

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

  // Validate Razorpay payment ID format (Skip if wallet completely covers the cost)
  const razorpayPaymentIdRegex = /^pay_[a-zA-Z0-9]{14}$/;
  const creditsRedeemed = calculateCreditsToRedeem(points_redeemed || 0, finalAmount);
  const redeemValueInr = calculateRedeemValueInr(creditsRedeemed, finalAmount);
  const amountToPay = Math.max(0, finalAmount - redeemValueInr);
  if (amountToPay > 0 && !razorpayPaymentIdRegex.test(finalPaymentId)) {
    return error(
      res,
      400,
      'Invalid payment ID format. Please provide a valid Razorpay payment ID.',
    );
  }

  // Overlap check moved inside transaction to acquire write-lock first
  // Promo code pre-check is now handled by pricingService inside calculateFinalBookingPrice

  // RE-USE SESSION RETRY LOGIC FOR TRANSIENT ERRORS (CONCURRENCY)
  const MAX_RETRIES = 10;
  let retryCount = 0;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  while (retryCount < MAX_RETRIES) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const selectedTables = Array.isArray(table_no) ? table_no : [table_no];

      // Sort tables to prevent pessimistic locking deadlocks
      const sortedTables = [...selectedTables].sort();

      // Acquire pessimistic write-lock on the relevant tables sequentially
      await Table.updateMany(
        { _id: { $in: sortedTables } },
        { $set: { updatedAt: new Date() } },
        { session },
      );

      const conflictingBooking = await Booking.findOne({
        entity_id,
        booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
        table_no: { $in: selectedTables },
        starts_at: { $lt: endsAt },
        ends_at: { $gt: startsAt },
      }).session(session);

      if (conflictingBooking) {
        await session.abortTransaction();
        session.endSession();
        return error(res, 409, 'Selected table is already booked for this time slot');
      }

      // --- Promo Code Atomic Update (Inside Transaction) ---
      let appliedPromo = null;
      if (pricingResult.promoApplied && pricingResult.promoApplied.promo_obj) {
        const promoId = pricingResult.promoApplied.promo_id;
        const promoObj = pricingResult.promoApplied.promo_obj;

        if (promoObj.special_promo_config?.first_booking_only) {
          const existingFirstBooking = await Booking.findOne({
            user_id,
            booking_status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
          }).session(session);
          if (existingFirstBooking) {
            throw new ErrorHandler('This offer is only valid for your first booking', 400);
          }
        }

        const updateQuery = {
          _id: promoId,
          $or: [{ max_uses: 0 }, { $expr: { $lt: ['$current_uses', '$max_uses'] } }],
        };

        if (promoObj.special_promo_config?.one_time_per_user) {
          updateQuery['used_by_users.user_id'] = { $ne: user_id };
        }

        const promoUpdateRes = await PromoCode.updateOne(
          updateQuery,
          {
            $inc: { current_uses: 1 },
            ...(promoObj.special_promo_config?.one_time_per_user
              ? { $push: { used_by_users: { user_id, used_at: new Date() } } }
              : {}),
          },
          { session },
        );

        if (promoUpdateRes.modifiedCount === 0) {
          throw new ErrorHandler('Promo code limit reached or already used', 400);
        }

        appliedPromo = promoObj;
      }

      const newBooking = new Booking({
        user_id,
        entity_id,
        booking_type,
        booking_name,
        durationType,
        starts_at: startsAt,
        ends_at: endsAt,
        table_no: selectedTables,
        no_of_guests,
        booking_purpose,
        booking_status: 'CONFIRMED',
        original_amount: original_total_price,
        total_price: finalAmount,
        points_redeemed: creditsRedeemed,
        redeemPointsValue: redeemValueInr,
        extra_price: 0,
        extended_hours: 0,
        payment_status: finalPaymentStatus,
        payment_id: finalPaymentId,
        payment_timestamp: new Date(),
        promo_code: appliedPromo ? appliedPromo.code : null,
        promo_code_id: appliedPromo ? appliedPromo._id : null,
        // Persist the discount amount so it can be reported/displayed on receipts
        promo_discount_amount: pricingResult.promoApplied?.discount_amount || 0,
        subscription_hours_used: pricingResult.hoursToDebit || 0,
        requires_food_order: requiresFoodOrder,
      });

      await newBooking.save({ session });

      // Deduct credit points if redeemed
      if (creditsRedeemed > 0) {
        const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
        await deductCreditPointsFIFO(user_id, creditsRedeemed, newBooking._id, 'Booking', session);
      }

      // Debit subscription quota hours atomically
      if (pricingResult.hoursToDebit > 0 && activeSub) {
        await ActiveSubscription.updateOne(
          { _id: activeSub._id },
          { $inc: { usedHours: pricingResult.hoursToDebit } },
          { session },
        );
      }

      // Credits are awarded when booking_status becomes COMPLETED (creditRewardService)

      await session.commitTransaction();
      session.endSession();

      // Invalidate entity cache for availability calculation
      invalidateEntityCache(entity_id);

      const entityOwner = await Entity.findById(entity_id)
        .select('owner name business_name')
        .populate('owner');

      if (entityOwner?.owner) {
        if (!newBooking.isConfirmationSent) {
          console.log(
            `[DEBUG] Attempting to send notifications. Owner: ${entityOwner.owner._id}, Customer: ${user_id}`,
          );
          const customer = await User.findById(user_id).select('name').lean();
          const bookingDateFormatted = formatDateIST(startsAt);
          const bookingTimeStr = `${formatTimeIST(startsAt)} - ${formatTimeIST(endsAt)}`;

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
              entityId: entity_id,
            },
          );

          // Mark as sent to prevent duplicates across controllers
          await Booking.findByIdAndUpdate(newBooking._id, { isConfirmationSent: true });

          console.log(`[DEBUG] createBookingNotification completed for booking ${newBooking._id}`);
        } else {
          console.log(`[DEBUG] Confirmation already sent for booking ${newBooking._id}. Skipping.`);
        }
      } else {
        console.log(`[DEBUG] No owner found for entity ${entity_id}. Skipping notification.`);
      }

      logger.info(
        `[TRANSACTION] [${new Date().toISOString()}] Action: addBooking | User: ${user_id} | Status: Success | Details: Booking created with ID ${newBooking._id}`,
      );
      // Real-time update via Socket.io
      emitBookingEvent({
        action: 'created',
        booking: newBooking.toObject ? newBooking.toObject() : newBooking,
        userId: user_id,
        entityOwnerId: entityOwner?.owner?._id,
        entityName: entityOwner?.business_name || entityOwner?.name || 'Workspace',
      });

      return success(res, 201, 'Booking created successfully', { data: newBooking });
    } catch (err) {
      await session.abortTransaction();
      session.endSession();

      // Check if it is a transient error (WriteConflict code 112 or label)
      const isTransient =
        (err.hasErrorLabel && err.hasErrorLabel('TransientTransactionError')) || err.code === 112;

      if (isTransient) {
        retryCount++;
        if (retryCount < MAX_RETRIES) {
          const backoff = Math.floor(Math.random() * 100) + 50; // 50ms - 150ms jittered backoff
          logger.warn(
            `TransientTransactionError in addBooking (Attempt ${retryCount}/${MAX_RETRIES}). Retrying after ${backoff}ms... Details: ${err.message}`,
          );
          await sleep(backoff);
          continue;
        }
      }
      logger.error(
        `[TRANSACTION] [${new Date().toISOString()}] Action: addBooking | User: ${user_id || 'unknown'} | Status: Error | Details: ${err.message}`,
      );
      throw err;
    }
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
  const { page = 1, limit = 10, userId, entityId, status, startDate, endDate, search } = req.query;

  // Auto-complete expired bookings asynchronously
  updateExpiredBookings(userId ? { user_id: userId } : {}).catch((err) =>
    logger.error('Auto-update expired bookings failed:', err),
  );

  let query = {};
  if (userId) {
    query.user_id = userId;
  }
  if (entityId) {
    query.entity_id = entityId;
  }

  // Search by user name/email or entity name
  if (search) {
    const searchRegex = new RegExp(search, 'i');
    const [matchingUsers, matchingEntities] = await Promise.all([
      User.find({ $or: [{ name: searchRegex }, { email: searchRegex }] })
        .select('_id')
        .lean(),
      Entity.find({ $or: [{ name: searchRegex }, { business_name: searchRegex }] })
        .select('_id')
        .lean(),
    ]);
    const userIds = matchingUsers.map((u) => u._id);
    const entityIds = matchingEntities.map((e) => e._id);
    query.$or = [];
    if (userIds.length) query.$or.push({ user_id: { $in: userIds } });
    if (entityIds.length) query.$or.push({ entity_id: { $in: entityIds } });
    // If no matches found, ensure no results are returned
    if (!query.$or.length) query.$or.push({ _id: null });
  }
  if (status) {
    query.booking_status = status;
  }
  if (startDate || endDate) {
    if (startDate) {
      query.starts_at = { ...(query.starts_at || {}), $gte: new Date(startDate) };
    }
    if (endDate) {
      query.ends_at = { ...(query.ends_at || {}), $lte: new Date(endDate) };
    }
  }

  const skip = (page - 1) * limit;

  const bookings = await Booking.find(query)
    .populate('user_id', 'name email')
    .populate('entity_id', 'name')
    .sort({ starts_at: -1 })
    .skip(skip)
    .limit(limit)
    .lean()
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
 * @description Deletes a booking by its ID. This is an administrative action.
 * @route DELETE /api/bookings/:bookingId
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */

/**
 * @description Retrieves all bookings for a specific user, with role-based access control.
 * Users can only view their own bookings, while entity managers can view bookings for their associated entity.
 * @route GET /api/bookings/user/:userId
 * @param {object} req - The request object containing the user ID in params.
 * @param {object} res - The response object.
 */
exports.getBookingByUser = asyncErrorHandler(async function (req, res) {
  const { userId } = req.params;

  // Auto-complete expired bookings asynchronously
  updateExpiredBookings({ user_id: userId }).catch((err) =>
    logger.error('Auto-update expired bookings failed:', err),
  );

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

  if (status && status.toUpperCase() !== 'ALL') {
    filter.booking_status = status.toUpperCase(); // Apply status filter, convert to uppercase to match enum
  }

  const userBookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate({
      path: 'entity_id',
      select: 'name address weeklyAvailability pricePerHour images location',
      populate: {
        path: 'address',
        select: 'formattedAddress',
      },
    })
    .sort({ starts_at: 1 })
    .lean();

  const now = new Date();

  const completedOrPastBookingIds = userBookings
    .filter((b) => b.booking_status === 'COMPLETED' || new Date(b.ends_at) < now)
    .map((b) => b._id);

  let feedbackSet = new Set();
  if (completedOrPastBookingIds.length > 0) {
    const feedbacks = await Feedback.find({ bookingId: { $in: completedOrPastBookingIds } })
      .select('bookingId')
      .lean();
    feedbackSet = new Set(feedbacks.map((f) => f.bookingId.toString()));
  }

  const bookingsWithFeedback = userBookings.map((booking) => {
    const bObj = { ...booking };
    const bookingEnd = new Date(bObj.ends_at);
    if (bObj.booking_status === 'COMPLETED' || bookingEnd < now) {
      bObj.hasFeedback = feedbackSet.has(bObj._id.toString());
    } else {
      bObj.hasFeedback = false;
    }
    return bObj;
  });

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

  const now = new Date();

  let filter = {};

  // Type filter using unified timestamps
  if (type === 'previous') {
    filter.ends_at = { $lt: now };
  } else if (type === 'active') {
    filter.starts_at = { $lte: now };
    filter.ends_at = { $gte: now };
  } else if (type === 'upcoming') {
    filter.starts_at = { $gt: now };
  } else {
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

  const sortOption = type === 'previous' ? { starts_at: -1 } : { starts_at: 1 };

  const bookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate('entity_id', 'name address weeklyAvailability pricePerHour images location')
    .limit(parseInt(limit))
    .skip((page - 1) * limit)
    .sort(sortOption)
    .lean();

  const totalBookings = await Booking.countDocuments(filter);

  const completedOrPastBookingIds = bookings
    .filter((b) => b.booking_status === 'COMPLETED' || new Date(b.ends_at) < now)
    .map((b) => b._id);

  let feedbackSet = new Set();
  if (completedOrPastBookingIds.length > 0) {
    const feedbacks = await Feedback.find({ bookingId: { $in: completedOrPastBookingIds } })
      .select('bookingId')
      .lean();
    feedbackSet = new Set(feedbacks.map((f) => f.bookingId.toString()));
  }

  const bookingsWithFeedback = bookings.map((booking) => {
    const bObj = { ...booking };
    const bookingEnd = new Date(bObj.ends_at);
    if (bObj.booking_status === 'COMPLETED' || bookingEnd < now) {
      bObj.hasFeedback = feedbackSet.has(bObj._id.toString());
    } else {
      bObj.hasFeedback = false;
    }
    return bObj;
  });

  success(res, 200, bookingsWithFeedback.length ? `Fetched ${type} bookings` : 'No record found', {
    data: bookingsWithFeedback,
    totalPages: Math.ceil(totalBookings / limit),
    currentPage: parseInt(page),
  });
});
/**
 * @description Filters bookings for an entity based on a specified date range, time range, and status.
 * Uses starts_at/ends_at for proper timestamp-based overlap queries.
 * @route GET /api/bookings/filter
 * @param {object} req - The request object containing query parameters for filtering (startDate, endDate, fromTime, toTime, status).
 * @param {object} res - The response object.
 */
exports.filterBookings = asyncErrorHandler(async (req, res) => {
  const { booking_start_date, booking_end_date, fromTime, toTime, status } = req.query;
  const user = req.user;
  if (!checkRole(user?.role, ['entity', 'entity_manager'])) {
    return error(res, 403, 'Access denied');
  }

  let filter = { entity_id: user.entity_id };

  // Build combined datetime filter using starts_at/ends_at
  if (booking_start_date || booking_end_date || fromTime || toTime) {
    const filterStartDate = booking_start_date ? new Date(booking_start_date) : null;
    const filterEndDate = booking_end_date ? new Date(booking_end_date) : null;

    if (filterStartDate && filterEndDate && filterStartDate > filterEndDate) {
      return error(res, 400, 'Start date cannot be after end date');
    }

    // Construct query start/end datetime combining date + time
    let queryStart = filterStartDate;
    let queryEnd = filterEndDate;

    if (queryStart && fromTime) {
      const [fh, fm] = fromTime.split(':').map(Number);
      queryStart = new Date(queryStart);
      queryStart.setUTCHours(fh, fm, 0, 0);
    }
    if (queryEnd && toTime) {
      const [th, tm] = toTime.split(':').map(Number);
      queryEnd = new Date(queryEnd);
      queryEnd.setUTCHours(th, tm, 0, 0);
    } else if (queryEnd) {
      queryEnd = new Date(queryEnd);
      queryEnd.setUTCHours(23, 59, 59, 999);
    }

    // Overlap: booking.starts_at < queryEnd AND booking.ends_at > queryStart
    if (queryStart && queryEnd) {
      filter.starts_at = { $lt: queryEnd };
      filter.ends_at = { $gt: queryStart };
    } else if (queryStart) {
      filter.ends_at = { $gt: queryStart };
    } else if (queryEnd) {
      filter.starts_at = { $lt: queryEnd };
    }
  }

  if (status) {
    filter.booking_status = status;
  }
  const bookings = await Booking.find(filter)
    .populate('user_id', 'name email contact_no')
    .populate('entity_id', 'name address')
    .populate('table_no', 'table_no occupancy isAvailable')
    .sort({ starts_at: -1 })
    .lean();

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

  // --- Status transition validation
  // CANCELLED is deliberately absent: this endpoint only flips a status field. Cancelling
  // through here skipped the refund, the subscription-hour return, the credit
  // restore/revoke, the table release and the Agenda sync — a paid booking would be voided
  // with the customer getting nothing back.
  const VALID_TRANSITIONS = {
    PENDING: ['CONFIRMED'],
    CONFIRMED: ['COMPLETED'],
    COMPLETED: [],
    CANCELLED: [],
  };

  if (status === 'CANCELLED') {
    return error(
      res,
      400,
      'Use PUT /api/cancel/:bookingId to cancel a booking; this endpoint does not process refunds.',
    );
  }

  const booking = await Booking.findById(bookingId).populate('user_id').populate('entity_id');
  if (!booking) {
    return error(res, 404, 'Booking not found');
  }

  // Ownership check. Without it any authenticated user could flip a stranger's booking by
  // guessing its id — completing someone else's session early, killing its Agenda job.
  // A scope miss is reported as 404 so booking ids cannot be probed.
  const actorId = req.user.user_id?.toString();
  const isAdminActor = req.user.role === 'admin';
  const ownsBooking = booking.user_id?._id?.toString() === actorId;
  const ownsEntity = booking.entity_id?.owner?.toString() === actorId;

  if (!isAdminActor && !ownsBooking && !ownsEntity) {
    return error(res, 404, 'Booking not found');
  }

  // Store old status for comparison
  const oldStatus = booking.booking_status;

  // Validate the transition
  const allowedTransitions = VALID_TRANSITIONS[oldStatus];
  if (allowedTransitions && !allowedTransitions.includes(status)) {
    return error(
      res,
      400,
      `Cannot transition booking from ${oldStatus} to ${status}. Allowed transitions: ${allowedTransitions.join(', ') || 'none'}`,
    );
  }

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

  if (status === 'COMPLETED' && oldStatus !== 'COMPLETED') {
    const { awardBookingCompletionCredits } = require('../services/creditRewardService');
    await awardBookingCompletionCredits(booking._id);
  }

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
        {
          bookingId: booking._id.toString(),
          newStatus: status,
          entityName: booking.entity_id.name,
        },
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
        {
          bookingId: booking._id.toString(),
          extendedHours: extendedHours,
          extraPrice: extraPrice,
          entityName: booking.entity_id.name,
        },
      );
    }
  }

  // Real-time update via Socket.io
  if (booking.user_id) {
    emitBookingEvent({
      action: 'statusChanged',
      booking: booking.toObject ? booking.toObject() : booking,
      userId: booking.user_id._id || booking.user_id,
      entityOwnerId: booking.entity_id?.owner,
      entityName: booking.entity_id?.name,
      extra: { oldStatus, newStatus: status },
    });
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

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: extendBookingHours | User: ${req.user?.user_id || 'unknown'} | Details: Extending booking ${bookingId} by ${extendedHours} hours`,
  );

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

    const isBookingOwner = booking.user_id._id.toString() === req.user.user_id?.toString();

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

    // Compute new ends_at from the new end date/time
    // Frontend passes date/time in local time (IST), so append +05:30 for correct UTC conversion
    const newEndsAt = new Date(`${newEndDate}T${newEndTime}:00+05:30`);

    // Validate extension doesn't exceed workspace working hours
    try {
      validateBookingTimes({
        bookingType: booking.booking_type,
        startsAt: new Date(booking.ends_at), // validating the extension block
        endsAt: newEndsAt,
        entity: booking.entity_id,
        isExtension: true,
      });
    } catch (validationErr) {
      throw new ErrorHandler(validationErr.message, 400);
    }

    // Sort tables to prevent pessimistic locking deadlocks
    const selectedTables = booking.table_no || [];
    const sortedTables = [...selectedTables].sort();

    // Acquire pessimistic write-lock on the relevant tables sequentially
    await Table.updateMany(
      { _id: { $in: sortedTables } },
      { $set: { updatedAt: new Date() } },
      { session },
    );

    const { paid_amount, payment_method, paymentId, points_redeemed } = req.body;
    let extraPrice = 0;
    let pointsToDeduct = Number(points_redeemed) || 0;
    let extensionHoursDebited = 0;

    // Conflict check for extended time
    const conflictingBooking = await Booking.findOne({
      _id: { $ne: booking._id },
      entity_id: booking.entity_id._id,
      booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
      table_no: { $in: booking.table_no },
      starts_at: { $lt: newEndsAt },
      ends_at: { $gt: booking.ends_at }, // Only checking the newly extended portion, or we can check from starts_at
    }).session(session);

    if (conflictingBooking) {
      throw new ErrorHandler('Table is already booked during the extended period', 409);
    }

    // Primarily rely on the true paid_amount passed from frontend payment completion.
    if (paid_amount !== undefined && paid_amount !== null) {
      // The true cost of the extension is the cash paid PLUS the INR value of credits redeemed
      extraPrice = Number(paid_amount) + creditsToInr(pointsToDeduct);
    } else {
      // Safe fallback: check active subs properly.
      const {
        getActiveSubscriptionForBooking,
        getQuotaForPlan,
        calculateStandardPrice,
      } = require('../services/pricingService');

      const entityPricePerHour = booking.entity_id.pricePerHour !== undefined ? booking.entity_id.pricePerHour : 150;
      const isSpecialPrice = entityPricePerHour !== 150;

      let activeSub = null;
      if (!isSpecialPrice) {
        activeSub = await getActiveSubscriptionForBooking(
          booking.user_id._id,
          booking.starts_at,
          newEndsAt,
        );
      }

      extensionHoursDebited = 0;

      if (activeSub && activeSub.plan) {
        const quota = getQuotaForPlan(activeSub.plan);
        if (quota) {
          const remainingHours = Math.max(0, quota.maxHours - (activeSub.usedHours || 0));
          const freeExtensionHours = Math.min(hours, remainingHours);
          const excessExtensionHours = Math.max(0, hours - remainingHours);
          const coveredGuests = Math.min(booking.no_of_guests || 1, quota.maxCoveredGuests);
          const extraGuests = Math.max(0, (booking.no_of_guests || 1) - quota.maxCoveredGuests);

          let coveredCost =
            excessExtensionHours > 0
              ? calculateStandardPrice(excessExtensionHours, entityPricePerHour) * coveredGuests
              : 0;
          let extraCost = extraGuests > 0 ? calculateStandardPrice(hours, entityPricePerHour) * extraGuests : 0;
          extraPrice = coveredCost + extraCost;
          extensionHoursDebited = freeExtensionHours;
        } else {
          extraPrice = calculateStandardPrice(hours, entityPricePerHour);
        }
      } else {
        extraPrice = calculateStandardPrice(hours, entityPricePerHour);
      }

      // Debit extension hours from subscription quota
      if (extensionHoursDebited > 0 && activeSub) {
        await ActiveSubscription.updateOne(
          { _id: activeSub._id },
          { $inc: { usedHours: extensionHoursDebited } },
          { session },
        );
      }
    }

    // Update ends_at directly — pre-save hook will sync legacy fields
    booking.ends_at = newEndsAt;

    booking.extended_hours = (booking.extended_hours || 0) + hours;
    booking.extra_price = (booking.extra_price || 0) + extraPrice;
    booking.total_price = (booking.total_price || 0) + extraPrice;
    booking.subscription_hours_used =
      (booking.subscription_hours_used || 0) +
      (typeof extensionHoursDebited !== 'undefined' ? extensionHoursDebited : 0);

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
      const { deductCreditPointsFIFO } = require('../helper/creditPointHelpers');
      await deductCreditPointsFIFO(
        booking.user_id,
        pointsToDeduct,
        booking._id,
        'Booking',
        session,
      );

      booking.points_redeemed = (booking.points_redeemed || 0) + pointsToDeduct;
      booking.redeemPointsValue =
        (booking.redeemPointsValue || 0) + creditsToInr(pointsToDeduct);
    }

    await booking.save({ session });

    // Extension credits are awarded when the booking is COMPLETED (creditRewardService)

    await session.commitTransaction();
    session.endSession();

    // Invalidate entity cache for availability calculation
    if (booking.entity_id) {
      invalidateEntityCache(booking.entity_id);
    }

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: extendBookingHours | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Booking ${bookingId} extended successfully`,
    );

    // Real-time update via Socket.io
    if (booking.user_id) {
      emitBookingEvent({
        action: 'extended',
        booking: booking.toObject ? booking.toObject() : booking,
        userId: booking.user_id,
        entityOwnerId: booking.entity_id?.owner,
        entityName: booking.entity_id?.name,
        extra: { extendedHours: hours, newEndsAt: booking.ends_at, extraPrice },
      });
    }

    // Sync Agenda Jobs
    await syncBookingExtension(bookingId, newEndsAt);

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
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: extendBookingHours | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: ${err.message}`,
    );
    throw err;
  }
});
exports.cancelBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { refund_type = 'credits' } = req.body; // 'payment_method' or 'credits'

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: cancelBooking | User: ${req.user?.user_id || 'unknown'} | Details: Cancelling booking ${bookingId} with refund type ${refund_type}`,
  );

  // Only professionals can cancel their own bookings
  if (!checkRole(req.user.role, ['professional'])) {
    return error(res, 403, 'Only professional users can cancel bookings');
  }

  const session = await mongoose.startSession();

  let bookingToReturn;
  let refundDetails = {};

  try {
    await session.withTransaction(async (session) => {
      const booking = await Booking.findOne({
        _id: bookingId,
        user_id: req.user.user_id,
      })
        .populate('entity_id', 'owner name')
        .session(session);

      if (!booking) {
        throw new Error('Booking not found or not owned by this user');
      }

      if (booking.booking_status === 'CANCELLED') {
        throw new Error('Booking is already canceled');
      }

      // --- Calculate Refund ---
      const {
        refundPercentage,
        label: refundLabel,
        hoursBefore,
      } = getRefundPercentage(booking.starts_at);

      const paidAmount = Math.max(
        0,
        booking.total_price -
          (booking.redeemPointsValue ||
            calculateRedeemValueInr(booking.points_redeemed, booking.total_price)),
      );
      const refundAmount = Math.round((paidAmount * refundPercentage) / 100);

      booking.booking_status = 'CANCELLED';
      booking.cancelled_at = new Date();
      booking.refund_percentage = refundPercentage;
      booking.refund_amount = refundAmount;
      booking.refund_type = refundAmount > 0 ? refund_type : 'none';
      booking.refund_status = refundAmount > 0 ? 'pending' : 'none';

      await booking.save({ session });
      bookingToReturn = booking;

      // Invalidate entity cache for availability calculation
      if (booking.entity_id) {
        invalidateEntityCache(booking.entity_id._id || booking.entity_id);
      }

      // Return subscription hours to quota
      if (booking.subscription_hours_used > 0) {
        const activeSub = await ActiveSubscription.findOne({
          subscriber: booking.user_id,
          status: { $in: ['active', 'pending_cancellation'] },
        }).session(session);

        if (activeSub) {
          await ActiveSubscription.updateOne(
            { _id: activeSub._id },
            { $inc: { usedHours: -booking.subscription_hours_used } },
            { session },
          );
          logger.info(
            `[SUBSCRIPTION] Returned ${booking.subscription_hours_used} hours to subscription ${activeSub._id} for cancelled booking ${bookingId}`,
          );
        }
      }

      // --- Process Credit Refund (If applicable) ---
      // Credits are worth exactly what the refund policy awards — the same figure the
      // payment_method branch sends to Razorpay. Do not reintroduce a separate credit
      // schedule here; the two channels must agree or the confirmation message lies.
      if (refundAmount > 0 && refund_type === 'credits') {
        // Convert ₹ refund amount to credits: ₹N → N / 0.50 credits so the
        // redeemable value of the awarded credits equals the full refund amount.
        const refundCredits = inrToCredits(refundAmount);
        await CreditPoint.create(
          [
            {
              userId: req.user.user_id,
              points: refundCredits,
              amount: refundAmount,
              source: 'CANCELLATION_REFUND',
              sourceId: booking._id,
              onModel: 'Booking',
              remarks: `Refund of ₹${refundAmount} as ${refundCredits} credits (${refundLabel})`,
              status: 'ACTIVE',
            },
          ],
          { session },
        );
        booking.refund_status = 'processed';
        await booking.save({ session });
      }

      // 1. Return redeemed points to the user & log explicit restoration entry
      const creditsRestored = await restoreRedeemedCredits(req.user.user_id, bookingId, {
        reason: 'Booking Cancelled - Redemption Reverted',
        venueName: booking.entity_id?.name,
        session,
      });

      // 2. Revoke credit points earned from this booking & log explicit revocation entry
      const earnedEntries = await CreditPoint.find({
        userId: req.user.user_id,
        $or: [{ bookingId: bookingId }, { sourceId: bookingId }],
        points: { $gt: 0 },
        source: { $ne: 'CANCELLATION_REFUND' },
        status: 'ACTIVE',
      }).session(session);

      let totalRevoked = 0;
      for (const entry of earnedEntries) {
        const avail = entry.points - (entry.redeemedPoints || 0);
        if (avail > 0) totalRevoked += avail;
        entry.status = 'REVOKED';
        entry.remarks = 'Booking Cancelled - Points Revoked';
        await entry.save({ session });
      }

      if (totalRevoked > 0) {
        const venueText = booking.entity_id?.name ? ` (${booking.entity_id.name})` : '';
        await CreditPoint.create(
          [
            {
              userId: req.user.user_id,
              points: -totalRevoked,
              amount: -creditsToInr(totalRevoked),
              source: 'CANCELLATION_POINTS_REVOKED',
              sourceId: booking._id,
              bookingId: booking._id,
              onModel: 'Booking',
              remarks: `Revoked ${totalRevoked} earned points for cancelled booking${venueText}`,
              status: 'REVOKED',
            },
          ],
          { session },
        );
      }

      // 3. Update table availability
      if (booking.table_no && booking.table_no.length > 0) {
        await Table.updateMany(
          { _id: { $in: booking.table_no } },
          { $set: { isAvailable: true } },
          { session },
        );
      }

      refundDetails = {
        amount: refundAmount,
        percentage: refundPercentage,
        type: refundAmount > 0 ? refund_type : 'none',
        status: booking.refund_status,
        policy: refundLabel,
        hoursBefore: hoursBefore,
        paidAmount: paidAmount,
        creditsRestored: creditsRestored || 0,
      };
    });
  } catch (error) {
    await session.endSession();
    return res.status(error.message.includes('not found') ? 404 : 400).json({
      success: false,
      message: error.message,
    });
  }

  await session.endSession();

  // --- Process External Refund (Razorpay) OUTSIDE Transaction ---
  if (refundDetails.amount > 0 && refund_type === 'payment_method' && bookingToReturn) {
    try {
      const transaction = await PaymentTransaction.findById(bookingToReturn.transactionId);
      if (transaction && transaction.paymentId && transaction.paymentId !== 'CREDIT_ONLY') {
        const refund = await razorpayService.createRefund(
          transaction.paymentId,
          refundDetails.amount,
          {
            booking_id: bookingId,
            reason: 'Booking cancellation',
          },
        );
        bookingToReturn.refund_id = refund.id;
        bookingToReturn.refund_status = 'processed';
        await bookingToReturn.save();
        refundDetails.status = 'processed';
      } else {
        // Fallback to credits if no valid Razorpay payment found. This runs outside the
        // transaction, so guard against a retry minting a second refund for the same booking.
        const alreadyRefunded = await CreditPoint.findOne({
          userId: req.user.user_id,
          sourceId: bookingToReturn._id,
          source: 'CANCELLATION_REFUND',
        }).select('_id');

        if (!alreadyRefunded) {
          // Convert ₹ refund amount to credits so redeemable value equals full refund.
          const fallbackRefundCredits = inrToCredits(refundDetails.amount);
          await CreditPoint.create({
            userId: req.user.user_id,
            points: fallbackRefundCredits,
            amount: refundDetails.amount,
            source: 'CANCELLATION_REFUND',
            sourceId: bookingToReturn._id,
            onModel: 'Booking',
            remarks: `Refund of ₹${refundDetails.amount} as ${fallbackRefundCredits} credits (${refundDetails.policy})`,
            status: 'ACTIVE',
          });
        }

        bookingToReturn.refund_type = 'credits';
        bookingToReturn.refund_status = 'processed';
        await bookingToReturn.save();

        refundDetails.type = 'credits';
        refundDetails.status = 'processed';
      }
    } catch (refundError) {
      console.error('Error processing refund:', refundError);
      bookingToReturn.refund_status = 'failed';
      await bookingToReturn.save();
      refundDetails.status = 'failed';
    }
  }

  // --- Create explicit PaymentTransaction record for Cancellation Refund ---
  if (refundDetails.amount > 0 && refundDetails.status === 'processed' && bookingToReturn) {
    try {
      const existingRefundTx = await PaymentTransaction.findOne({
        user: req.user.user_id,
        bookingId: bookingToReturn._id,
        type: 'cancellation_refund',
      });

      if (!existingRefundTx) {
        await PaymentTransaction.create({
          user: req.user.user_id,
          bookingId: bookingToReturn._id,
          orderId: `refund_${bookingToReturn._id}`,
          paymentId: bookingToReturn.refund_id || `REFUND_${bookingToReturn._id}`,
          amount: refundDetails.amount,
          finalAmount: refundDetails.amount,
          currency: 'INR',
          status: 'refunded',
          type: 'cancellation_refund',
          workspace: bookingToReturn.entity_id?.name || 'Workspace',
          bookingType: bookingToReturn.booking_type,
          durationType: bookingToReturn.durationType,
          remarks: `Refund of ₹${refundDetails.amount} for cancelled booking (${refundDetails.policy})`,
        });
      }
    } catch (txErr) {
      console.error('Error creating refund payment transaction:', txErr);
    }
  }

  // --- Reverse the entity payout and platform commission ---
  // Runs here, after the Razorpay leg, because refund_status is only final at this point.
  // Never claw back while the customer's refund is still failed or pending — that would
  // just move the loss around. Subscription-covered bookings still reverse their subsidy
  // even at a 0% cash tier, because the hours went back to the user's quota in full.
  try {
    const refundSettled =
      bookingToReturn.refund_status === 'processed' || bookingToReturn.subscription_hours_used > 0;

    if (refundSettled) {
      await reverseCommissionAndDebitEntity({
        sourceType: 'Booking',
        sourceId: bookingToReturn._id,
        reversalPercentage: bookingToReturn.refund_percentage || 0,
        reason: 'booking_cancelled',
        refundId: bookingToReturn.refund_id || null,
      });
    }
  } catch (reversalError) {
    logger.error(
      `[COMMISSION-REVERSAL] Booking ${bookingId} payout reversal failed: ${reversalError.message}`,
    );
  }

  // Notify entity owner about the cancellation
  try {
    if (bookingToReturn.entity_id && bookingToReturn.entity_id.owner) {
      await notifyBookingStatusChange(
        req.user.user_id,
        bookingToReturn.entity_id.owner,
        bookingId,
        'CANCELLED',
        false,
      );
    }
  } catch (notificationError) {
    console.error('Error sending cancellation notification to owner:', notificationError);
  }

  // Notify the user who cancelled the booking (confirmation)
  try {
    let refundMsg = ' No refund is applicable for this cancellation.';
    if (refundDetails.amount > 0 || refundDetails.creditsRestored > 0) {
      const parts = [];
      if (refundDetails.amount > 0) {
        parts.push(`₹${refundDetails.amount} (${refundDetails.percentage}%) to your ${refundDetails.type === 'payment_method' ? 'payment method' : 'credits'}`);
      }
      if (refundDetails.creditsRestored > 0) {
        parts.push(
          `₹${creditsToInr(refundDetails.creditsRestored)} (${refundDetails.creditsRestored} credits restored from redemption)`,
        );
      }
      refundMsg = ` A refund of ${parts.join(' and ')} will be processed.`;
    }

    await createAndQueueNotification(
      req.user.user_id,
      NOTIFICATION_TYPES.BOOKING,
      'booking_cancelled_customer',
      {
        entityName: bookingToReturn.entity_id.name,
        bookingId: bookingToReturn._id.toString(),
      },
      `Your booking at ${bookingToReturn.entity_id.name} has been cancelled`,
      `Your booking for ${bookingToReturn.entity_id.name} has been successfully cancelled.${refundMsg}`,
      {
        bookingId: bookingToReturn._id.toString(),
        status: 'CANCELLED',
        entityName: bookingToReturn.entity_id.name,
        refundAmount: refundDetails.amount,
        refundPercentage: refundDetails.percentage,
        refundType: refundDetails.type,
      },
      bookingToReturn._id.toString(),
      `Booking Cancelled - ${bookingToReturn.entity_id.name}`,
      'general_notification',
      {
        message: `Your booking for ${bookingToReturn.entity_id.name} has been successfully cancelled.${refundMsg}`,
      },
    );
  } catch (notificationError) {
    console.error('Error sending cancellation confirmation to user:', notificationError);
  }

  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: cancelBooking | User: ${req.user?.user_id || 'unknown'} | Status: Success | Details: Booking ${bookingId} cancelled with refund amount ${refundDetails.amount}`,
  );

  // Real-time update via Socket.io
  if (bookingToReturn.user_id) {
    emitBookingEvent({
      action: 'cancelled',
      booking: bookingToReturn.toObject ? bookingToReturn.toObject() : bookingToReturn,
      userId: bookingToReturn.user_id,
      entityOwnerId: bookingToReturn.entity_id?.owner,
      entityName: bookingToReturn.entity_id?.name,
      extra: {
        refundAmount: refundDetails.amount,
        refundPercentage: refundDetails.percentage,
        refundType: refundDetails.type,
        creditsRestored: refundDetails.creditsRestored,
      },
    });
  }

  // Sync Agenda Jobs
  await syncBookingCancellation(bookingId);

  success(res, 200, 'Booking canceled successfully', {
    data: bookingToReturn,
    refund: refundDetails,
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
  const { starts_at: newStartsAtRaw, ends_at: newEndsAtRaw } = req.body;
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

  const newStartsAt = new Date(newStartsAtRaw);
  const newEndsAt = new Date(newEndsAtRaw);

  if (isNaN(newStartsAt) || isNaN(newEndsAt)) {
    return error(res, 400, 'Invalid starts_at or ends_at timestamp');
  }
  if (newEndsAt <= newStartsAt) {
    return error(res, 400, 'ends_at must be after starts_at');
  }

  // Validate duration is maintained
  const oldDurationMs = booking.ends_at - booking.starts_at;
  const newDurationMs = newEndsAt - newStartsAt;
  if (Math.abs(newDurationMs - oldDurationMs) > 60000) {
    // 1 minute tolerance
    return error(res, 400, 'Rescheduling must maintain the original booking duration.');
  }

  // Ensure rescheduled time doesn't bypass workspace operating hours
  try {
    const entityDoc = await Entity.findById(booking.entity_id);
    validateBookingTimes({
      bookingType: booking.booking_type,
      startsAt: newStartsAt,
      endsAt: newEndsAt,
      entity: entityDoc,
      isExtension: true, // We treat reschedule similarly to extension: it can happen closer to the wire
    });
  } catch (validationErr) {
    return error(res, validationErr.statusCode || 400, validationErr.message);
  }

  // If this booking used subscription hours, ensure the new time is still within a valid subscription
  if (booking.subscription_hours_used > 0) {
    const { getActiveSubscriptionForBooking } = require('../services/pricingService');
    const activeSub = await getActiveSubscriptionForBooking(
      booking.user_id,
      newStartsAt,
      newEndsAt,
    );
    if (!activeSub) {
      return error(res, 400, 'The new time falls outside your active subscription period.');
    }
  }

  // Conflict detection using unified timestamps
  const selectedTables = booking.table_no;
  const conflictingBooking = await Booking.findOne({
    _id: { $ne: bookingId },
    entity_id: booking.entity_id,
    booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
    table_no: { $in: selectedTables },
    starts_at: { $lt: newEndsAt },
    ends_at: { $gt: newStartsAt },
  });

  if (conflictingBooking) {
    return error(
      res,
      409,
      'The current table is not available for this time slot. Please choose another time.',
    );
  }

  // Update unified timestamps — pre-save hook syncs legacy fields
  booking.starts_at = newStartsAt;
  booking.ends_at = newEndsAt;

  await booking.save();

  // Sync Agenda Jobs
  await syncBookingReschedule(bookingId, newStartsAt, newEndsAt);

  success(res, 200, 'Booking rescheduled successfully', { data: booking });
});

// ─── GET CONFIRMED BOOKINGS FOR ENTITY (Food Order Integration) ───────────────
exports.getConfirmedBookingsForEntity = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { entityId } = req.params;
  const now = new Date();

  const bookings = await Booking.find({
    user_id: userId,
    entity_id: entityId,
    booking_status: 'CONFIRMED',
    ends_at: { $gte: now }, // Only bookings that haven't ended yet
  })
    .populate('entity_id', 'name')
    .sort({ starts_at: 1 })
    .lean();

  // Annotate each booking with whether it's currently active or upcoming
  const annotated = bookings.map((b) => ({
    ...b,
    isActive: b.starts_at <= now && b.ends_at >= now,
    isUpcoming: b.starts_at > now,
  }));

  success(res, 200, 'Confirmed bookings fetched', {
    bookings: annotated,
    hasConfirmedBooking: annotated.length > 0,
  });
});

/**
 * @description Calls a waiter for a specific booking. Notifies the entity manager.
 * @route POST /api/bookings/:bookingId/call-waiter
 * @param {object} req - The request object.
 * @param {object} res - The response object.
 */
const WAITER_CALL_COOLDOWN_MS = 2 * 60 * 1000;

exports.callWaiter = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user.user_id;

  const booking = await Booking.findOne({ _id: bookingId, user_id: userId })
    .populate('user_id', 'name')
    .populate('table_no', 'table_no');

  if (!booking) {
    return error(res, 404, 'Booking not found or not associated with your account');
  }

  // Ensure booking is currently active
  const now = new Date();
  if (booking.starts_at > now || booking.ends_at < now || booking.booking_status !== 'CONFIRMED') {
    return error(res, 400, 'Waiter can only be called for active confirmed bookings');
  }

  // Cooldown check (2 minutes). Only ever stamped after a call was successfully queued, so a
  // delivery failure never strands the customer here.
  const lastCalledAt = booking.lastWaiterCalledAt ? new Date(booking.lastWaiterCalledAt) : null;
  if (lastCalledAt && now - lastCalledAt < WAITER_CALL_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((WAITER_CALL_COOLDOWN_MS - (now - lastCalledAt)) / 1000);
    return error(
      res,
      429,
      `You've already called a waiter. You can call again in ${retryAfterSeconds} seconds.`,
      { retryAfterSeconds, lastWaiterCalledAt: lastCalledAt },
    );
  }

  const entity = await Entity.findById(booking.entity_id).select('owner business_name name').lean();
  if (!entity) {
    return error(res, 404, 'Workspace not found');
  }
  // `owner` is optional on Entity and is only set when the venue was onboarded by an
  // entity_manager — referral-partner-onboarded venues have none, so there is nobody to alert.
  if (!entity.owner) {
    return error(
      res,
      409,
      'This workspace has not set up waiter calls yet. Please ask a staff member directly.',
    );
  }

  const tableNo =
    booking.table_no && booking.table_no.length > 0
      ? booking.table_no.map((t) => t.table_no).join(', ')
      : '';

  try {
    await notifyWaiterCalled(entity.owner, {
      bookingId: booking._id,
      entityId: booking.entity_id,
      customerName: booking.user_id?.name || 'A customer',
      tableNo,
      entityName: entity.business_name || entity.name || 'your workspace',
    });
  } catch (notifyError) {
    logger.error('callWaiter: failed to queue waiter notification', notifyError);
    return error(
      res,
      502,
      'We could not reach the workspace right now. Please try again or ask a staff member directly.',
    );
  }

  // Stamp the cooldown only once the alert is durably queued.
  booking.lastWaiterCalledAt = now;
  await booking.save();

  success(res, 200, 'Waiter called successfully', {
    calledAt: now,
    nextCallAllowedAt: new Date(now.getTime() + WAITER_CALL_COOLDOWN_MS),
  });
});
