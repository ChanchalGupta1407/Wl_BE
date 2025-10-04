const { Accepted } = require("../constants");
const mongoose = require("mongoose");
const {
  createBookingNotification,
  notifyBookingStatusChange,
} = require("../helper/notification-helper");
const Booking = require("../models/booking");
const Entity = require("../models/entity");
const User = require("../models/user");
const CreditPoint = require("../models/creditpoint");
const dotenv = require("dotenv");
dotenv.config();
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");
const {
  validateRequiredFields,
  isValidObjectId,
  checkRole,
} = require("../utils/validationHelpers");

/**
 * @description Creates a new booking for a professional user. It includes comprehensive validation for booking type, dates, times, and payment.
 * It also handles credit point allocation and sends notifications to the entity owner.
 * @route POST /api/bookings
 * @param {object} req - The request object containing booking details.
 * @param {object} res - The response object.
 */
exports.addBooking = asyncErrorHandler(async function (req, res) {
  const user = req.user;

  // PROFESSIONAL ROLE ONLY
  if (!checkRole(user.role, ["professional"])) {
    return error(res, 403, "Only professionals are allowed to create bookings");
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
    total_price,
    payment_status,
  } = req.body;

  // Basic required fields
  const validationError = validateRequiredFields(req.body, [
    "user_id",
    "entity_id",
    "booking_type",
    "booking_name",
    "booking_start_date",
    "booking_end_date",
    "booking_start_time",
    "booking_end_time",
    "table_no",
    "no_of_guests",
    "booking_purpose",
    "payment_id",
  ]);
  if (validationError) {
    return error(res, 400, validationError);
  }

  if (!isValidObjectId(user_id) || !isValidObjectId(entity_id)) {
    return error(res, 400, "Invalid User ID or Entity ID.");
  }

  // Validate booking_type
  if (!["Weekly", "Daily"].includes(booking_type)) {
    return error(res, 400, "booking_type must be Weekly or Daily");
  }

  // Find entity and enforce Individual booking policy
  const entity = await Entity.findById(entity_id);
  if (!entity) return error(res, 404, "Entity not found");

  if (booking_name === "Individual" && !entity.allowIndividualBooking) {
    return error(
      res,
      400,
      "This cafe/restaurant does not allow individual bookings",
    );
  }

  // Parse dates (accept YYYY-MM-DD)
  const startDate = new Date(booking_start_date);
  const endDate = new Date(booking_end_date);
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return error(res, 400, "Invalid date format. Use YYYY-MM-DD.");
  }

  const dateOnly = (d) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const start = dateOnly(startDate);
  const end = dateOnly(endDate);

  if (end < start) {
    return error(
      res,
      400,
      "booking_end_date must be on or after booking_start_date",
    );
  }

  const diffDays = Math.round((end - start) / (24 * 60 * 60 * 1000)) + 1;
  if (booking_type === "Weekly" && diffDays !== 7) {
    return error(res, 400, "Weekly booking must be exactly 7 days");
  }
  if (booking_type === "Daily" && diffDays >= 7) {
    return error(res, 400, "Daily booking must be less than 7 days");
  }

  // Validate times HH:MM
  const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
  if (
    !timeRegex.test(booking_start_time) ||
    !timeRegex.test(booking_end_time)
  ) {
    return error(res, 400, "Invalid time format. Use HH:MM (24h).");
  }
  const parseTime = (t) => {
    const [hh, mm] = t.split(":").map(Number);
    return hh * 60 + mm;
  };
  const startMin = parseTime(booking_start_time);
  const endMin = parseTime(booking_end_time);
  const durationHours = (endMin - startMin) / 60;
  const hourlyRate = 150;
  let totalPrice = 0;
  if (booking_type === "Weekly") {
    totalPrice = hourlyRate * durationHours * 7;
  } else if (booking_type === "Daily") {
    totalPrice = hourlyRate * durationHours * diffDays;
  }
  if (parseTime(booking_end_time) <= parseTime(booking_start_time)) {
    return error(res, 400, "booking_end_time must be after booking_start_time");
  }

  // Validate Razorpay payment ID format
  const razorpayPaymentIdRegex = /^pay_[a-zA-Z0-9]{14}$/;
  if (!razorpayPaymentIdRegex.test(payment_id)) {
    return error(
      res,
      400,
      "Invalid payment ID format. Please provide a valid Razorpay payment ID.",
    );
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const newBooking = new Booking({
      user_id,
      entity_id,
      booking_type,
      booking_name,
      booking_start_date: start,
      booking_end_date: end,
      booking_start_time,
      booking_end_time,
      table_no,
      no_of_guests,
      booking_purpose,
      booking_status: "ACCEPTED",
      total_price: totalPrice,
      extra_price: 0,
      extended_hours: 0,
      payment_status,
      payment_id,
      payment_timestamp: new Date(),
    });

    await newBooking.save({ session });

    const pointsAmount = Math.floor(totalPrice);

    if (pointsAmount > 0) {
      const creditPoint = new CreditPoint({
        userId: user_id,
        booking_id: newBooking._id,
        amount: totalPrice,
        points: pointsAmount,
        status: "ACTIVE",
      });
      await creditPoint.save({ session });
    }

    await session.commitTransaction();
    session.endSession();

    // Notify owner
    const entityOwner = await Entity.findById(entity_id)
      .select("owner")
      .populate("owner");
    if (entityOwner && entityOwner.owner) {
      await createBookingNotification(
        newBooking.user_id,
        entityOwner.owner._id,
        newBooking._id,
      );
    }

    success(res, 201, "Booking created successfully", { data: newBooking });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    console.error("Error in booking transaction:", err);
    throw err;
  }
});
/**
 * @description Retrieves bookings based on the authenticated user's role.
 * Entity managers can see bookings for their entity, professionals see their own bookings, and regular users see their own bookings.
 * Supports optional status filtering and pagination.
 * @route GET /api/bookings
 * @param {object} req - The request object containing optional 'status', 'limit', and 'page' query parameters.
 * @param {object} res - The response object.
 */
exports.getBookings = asyncErrorHandler(async function (req, res) {
  const { status, limit = 10, page = 1 } = req.query;
  let filter = {};

  //entity_manager can see bookings for their entity
  if (checkRole(req.user.role, ["entity", "entity_manager"])) {
    filter.entity_id = req.user.entity_id;
  }
  // proffesional can see only their own bookings
  else if (checkRole(req.user.role, ["professional"])) {
    filter.user_id = req.user.user_id;
  }
  // For regular users, show only their own bookings
  else if (checkRole(req.user.role, ["user"])) {
    filter.user_id = req.user.user_id;
  } else {
    return error(res, 403, "Access denied");
  }

  if (status) filter.booking_status = status;

  const bookings = await Booking.find(filter)
    .populate("user_id", "name email contact_no")
    .populate("entity_id", "name address")
    .limit(parseInt(limit))
    .skip((page - 1) * limit)
    .sort({ booking_start_date: -1, booking_start_time: -1 });

  const totalBookings = await Booking.countDocuments(filter);

  success(res, 200, "Fetched bookings", {
    data: bookings,
    totalPages: Math.ceil(totalBookings / limit),
    currentPage: parseInt(page),
  });
}); /**
 * @description Retrieves a single booking by its unique ID.
 * @route GET /api/bookings/:bookingId
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.getBookingById = asyncErrorHandler(async function (req, res) {
  const bookingId = req.params.bookingId;
  if (!isValidObjectId(bookingId)) {
    return error(res, 400, "Invalid booking ID format");
  }

  const booking = await Booking.findById(bookingId)
    .populate("user_id", "name email contact_no")
    .populate("entity_id", "name address");

  if (!booking) {
    return error(res, 404, "Booking not found");
  }

  success(res, 200, "Booking fetched successfully", { body: booking });
});
/**
 * @description Retrieves all bookings with filtering and pagination options. This API is typically for administrative use.
 * @route GET /api/bookings/all
 * @param {object} req - The request object containing query parameters for filtering (userId, entityId, status, startDate, endDate) and pagination (page, limit).
 * @param {object} res - The response object.
 */
exports.getAllBookings = asyncErrorHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    userId,
    entityId,
    status,
    startDate,
    endDate,
  } = req.query;

  let query = {};
  if (userId) {
    if (!isValidObjectId(userId)) {
      return error(res, 400, "Invalid User ID.");
    }
    query.user = userId;
  }
  if (entityId) {
    if (!isValidObjectId(entityId)) {
      return error(res, 400, "Invalid Entity ID.");
    }
    query.entity = entityId;
  }
  if (status) {
    query.status = status;
  }
  if (startDate || endDate) {
    query.bookingDate = {};
    if (startDate) {
      query.bookingDate.$gte = new Date(startDate);
    }
    if (endDate) {
      query.bookingDate.$lte = new Date(endDate);
    }
  }

  const skip = (page - 1) * limit;

  const bookings = await Booking.find(query)
    .populate("user", "name email")
    .populate("entity", "name")
    .sort({ bookingDate: -1 })
    .skip(skip)
    .limit(limit)
    .exec();

  const totalBookings = await Booking.countDocuments(query);

  success(res, 200, "Successfully fetched all bookings", {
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

  if (!isValidObjectId(bookingId)) {
    return error(res, 400, "Invalid booking ID format");
  }

  if (
    !status ||
    !["Pending", "Confirmed", "Cancelled", "Completed"].includes(status)
  ) {
    return error(res, 400, "Invalid status provided.");
  }

  const booking = await Booking.findByIdAndUpdate(
    bookingId,
    { status },
    { new: true },
  )
    .populate("user", "name email")
    .populate("entity", "name");

  if (!booking) {
    return error(res, 404, "Booking not found");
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

  if (!isValidObjectId(bookingId)) {
    return error(res, 400, "Invalid booking ID format");
  }

  const booking = await Booking.findByIdAndDelete(bookingId);

  if (!booking) {
    return error(res, 404, "Booking not found");
  }

  success(res, 200, "Booking deleted successfully");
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
  let filter = {};

  if (checkRole(req.user.role, ["user", "professional"])) {
    if (req.user.user_id !== userId) {
      return error(res, 403, "Access denied");
    }
    filter.user_id = userId;
  } else if (checkRole(req.user.role, ["entity", "entity_manager"])) {
    filter.entity_id = req.user.entity_id;

    if (userId) {
      filter.user_id = userId;
    }
  } else {
    return error(res, 403, "Access denied");
  }

  const userBookings = await Booking.find(filter)
    .populate("user_id", "name email contact_no")
    .populate("entity_id", "name address")
    .sort({ booking_start_date: 1, booking_start_time: 1 });

  success(res, 200, "User's bookings fetched", { data: userBookings });
});
/**
 * @description Retrieves bookings for a user, categorized as 'upcoming' or 'previous', with pagination and role-based access control.
 * @route GET /api/bookings/user/:userId/type
 * @param {object} req - The request object containing the user ID in params and optional 'type', 'limit', 'page' query parameters.
 * @param {object} res - The response object.
 */
exports.getBookingsByType = asyncErrorHandler(async function (req, res) {
  const { userId } = req.params;
  const { type = "upcoming", limit = 10, page = 1 } = req.query;

  const currentDate = new Date();
  const today = new Date(
    Date.UTC(
      currentDate.getUTCFullYear(),
      currentDate.getUTCMonth(),
      currentDate.getUTCDate(),
    ),
  );

  let filter = {};

  // Type filter
  if (type === "previous") {
    filter.booking_end_date = { $lt: today };
  } else if (type === "upcoming") {
    filter.booking_start_date = { $gte: today };
  } else {
    return error(res, 400, "Invalid type. Use 'previous' or 'upcoming'.");
  }

  // Role-based access
  if (checkRole(req.user.role, ["user", "professional"])) {
    if (String(userId) !== String(req.user.user_id)) {
      return error(res, 403, "Access denied");
    }
    filter.user_id = req.user.user_id;
  } else if (checkRole(req.user.role, ["entity", "entity_manager"])) {
    filter.entity_id = req.user.entity_id;
  }

  const sortOption =
    type === "previous"
      ? { booking_start_date: -1, booking_start_time: -1 }
      : { booking_start_date: 1, booking_start_time: 1 };

  const bookings = await Booking.find(filter)
    .populate("user_id", "name email contact_no")
    .populate("entity_id", "name address")
    .limit(parseInt(limit))
    .skip((page - 1) * limit)
    .sort(sortOption);

  const totalBookings = await Booking.countDocuments(filter);

  success(
    res,
    200,
    bookings.length ? `Fetched ${type} bookings` : "No record found",
    {
      data: bookings,
      totalPages: Math.ceil(totalBookings / limit),
      currentPage: parseInt(page),
    },
  );
});
/**
 * @description Filters bookings for an entity based on a specified date range, time range, and status.
 * This API is accessible only by entity managers or roles associated with an entity.
 * @route GET /api/bookings/filter
 * @param {object} req - The request object containing query parameters for filtering (booking_start_date, booking_end_date, fromTime, toTime, status).
 * @param {object} res - The response object.
 */
exports.filterBookings = asyncErrorHandler(async (req, res) => {
  const { booking_start_date, booking_end_date, fromTime, toTime, status } =
    req.query;
  const user = req.user;
  if (!checkRole(user?.role, ["entity", "entity_manager"])) {
    return error(res, 403, "Access denied");
  }

  let filter = { entity_id: user.entity_id };
  if (booking_start_date || booking_end_date) {
    const filterStartDate = booking_start_date
      ? new Date(booking_start_date)
      : null;
    const filterEndDate = booking_end_date ? new Date(booking_end_date) : null;
    if (filterStartDate && filterEndDate && filterStartDate > filterEndDate) {
      return error(res, 400, "Start date cannot be after end date");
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
      filter.$or = [
        { booking_start_time: fromTime },
        { booking_end_time: toTime },
      ];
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
    .populate("user_id", "name email contact_no")
    .populate("entity_id", "name address")
    .sort({ booking_start_date: -1, booking_start_time: -1 });

  success(
    res,
    200,
    bookings.length > 0
      ? "Filtered bookings fetched successfully"
      : "No bookings found",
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

  if (!isValidObjectId(bookingId)) {
    return error(res, 400, "Invalid booking ID format");
  }

  const booking = await Booking.findById(bookingId).populate("entity_id");
  if (!booking) {
    return error(res, 404, "Booking not found");
  }

  // Update booking status
  booking.booking_status = status;
  if (extendedHours && status === "ACCEPTED") {
    const hourlyPrice = booking.entity_id.price_per_hour || 150;
    const extraPrice = hourlyPrice * extendedHours;

    booking.extended_hours = `${extendedHours} hours`;
    booking.extra_price = extraPrice;
  }

  await booking.save();

  success(res, 200, "Booking updated successfully", { booking });
});

/**
 * @description Allows a professional user to cancel their own booking.
 * Upon cancellation, associated credit points are removed, and the entity owner is notified.
 * @route PUT /api/bookings/:bookingId/cancel
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.cancelBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;

  // Only professionals can cancel their own bookings
  if (!checkRole(req.user.role, ["professional"])) {
    return error(res, 403, "Only professional users can cancel bookings");
  }

  if (!isValidObjectId(bookingId) || !isValidObjectId(req.user.user_id)) {
    return error(res, 400, "Invalid ID format.");
  }

  const booking = await Booking.findOne({
    _id: bookingId,
    user_id: req.user.user_id,
  }).populate("entity_id", "owner");
  if (!booking) {
    return error(res, 404, "Booking not found or not owned by this user");
  }

  if (booking.booking_status.toLowerCase() === "cancelled") {
    return error(res, 400, "Booking is already canceled");
  }

  booking.booking_status = "CANCELLED";
  await booking.save();

  // Remove credit points associated with this booking
  try {
    await CreditPoint.deleteMany({
      userId: req.user.user_id,
      booking_id: bookingId,
    });
  } catch (creditError) {
    console.error("Error removing credit points:", creditError);
  }

  // Notify entity owner about the cancellation
  try {
    if (booking.entity_id && booking.entity_id.owner) {
      await notifyBookingStatusChange(
        req.user.user_id,
        booking.entity_id.owner,
        bookingId,
        "CANCELLED",
      );
    }
  } catch (notificationError) {
    console.error(
      "Error sending cancellation notification:",
      notificationError,
    );
  }

  success(res, 200, "Booking canceled successfully", { data: booking });
});
/**
 * @description Deletes a booking by its ID. This is a hard delete and should be used with caution.
 * @route DELETE /api/bookings/:bookingId/delete
 * @param {object} req - The request object containing the booking ID in params.
 * @param {object} res - The response object.
 */
exports.deleteBooking = asyncErrorHandler(async function (req, res) {
  const { bookingId } = req.params;

  if (!isValidObjectId(bookingId)) {
    return error(res, 400, "Invalid booking ID format");
  }

  const deletedBooking = await Booking.findByIdAndDelete(bookingId);

  if (!deletedBooking) {
    return error(res, 404, "Booking not found");
  }

  success(res, 200, "Booking deleted successfully", {
    booking: deletedBooking,
  });
});
