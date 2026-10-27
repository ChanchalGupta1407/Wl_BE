/**
 * @module EventController
 * @description
 * Handles public and host-facing event operations (creation, fetching, updates, registration).
 *
 * ARCHITECTURAL DESIGN:
 * 1. Unified Normalization: All incoming payloads go through `normalizeEventPayload` (from eventWorkflowUtils.js)
 *    to guarantee that date, time, capacity, and location structures are strictly enforced before saving.
 * 2. Shared Utilities: Logic for calculating prices, verifying venue linkages, and reserving seats is
 *    abstracted into standalone services rather than bloating this controller.
 * 3. Notification Wrappers: Emails and in-app notifications are dispatched asynchronously via
 *    `eventEmailHelper.js` which natively interfaces with SES (`sendEmail`) and internal sockets (`createAndQueueNotification`).
 */
const crypto = require('crypto');
const { success, error } = require('../utils/responseHandler');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Parser } = require('json2csv');
const qrcode = require('qrcode');
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const EventInvite = require('../models/eventInvite');
const Entity = require('../models/entity');
const Address = require('../models/address');
const PromoCode = require('../models/promoCodes');
const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const razorpayService = require('../services/razorpayService');
const { calculateEventPrice } = require('../services/eventPricingService');
const logger = require('../utils/logger');
const {
  getConfirmedBookedSeats,
  syncEventRemainingSeats,
  reserveEventSeats,
} = require('../utils/eventSeatUtils');
const { formatEventForClient, isEventPast } = require('../utils/eventUtils');
const { eventCache, getOrSetCache, invalidateEventCache } = require('../utils/cache');
const {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
  validateEventVenuePayload,
  resolveEventVenueLink,
  ensureEventJoinEligibility,
  resolveEventJoinUser,
  deriveEventSource,
  getStringOrDefault,
  normalizeEventPayload,
} = require('../utils/eventWorkflowUtils');
const { isProfessionalProfileComplete } = require('../utils/validationHelpers');
const {
  sendEventCreatedToHost,
  sendEventModerationToHost,
  notifyUserJoinedEvent,
  sendEventChangeRequestToAdmins,
  sendEventInviteEmail,
  sendEventInviteRequestConfirmation,
  sendEventInviteRequestNotifyHost,
  sendEventInviteRequestRejected,
  sendEventInviteApprovedEmail,
  sendEventUpdatedNotifications,
} = require('../helper/eventEmailHelper');
const User = require('../models/user');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { error: sendError } = require('../utils/responseHandler');
const {
  validateEventCouponsPayload,
  syncEventPromoCodes,
  attachPromoCodesToEvents,
} = require('../utils/promoCodeUtils');
const subscriptionService = require('../services/subscriptionService');


/**
 * Creates a new event request.
 *
 * @route POST /api/events
 * @access Private (Professionals & Entities)
 * @description
 * 1. Intercepts frontend payload and applies `normalizeEventPayload`.
 * 2. Resolves venue links (verifies the venue ID or fallback manual text location).
 * 3. Saves the event as "Pending Approval" (or "Approved" if an Admin is testing it).
 * 4. Dispatches an async email to the host via SES wrapper (`sendEventCreatedToHost`).
 */
// Create a new event
exports.createEvent = asyncErrorHandler(async (req, res) => {
  const hostId = req.user?.user_id;
  const userObject = await User.findById(hostId);

  if (!isProfessionalProfileComplete(userObject)) {
    return sendError(res, 403, 'Please complete your profile before creating an event.');
  }

  // Parse arrays sent as JSON strings via FormData
  ['coupons', 'highlights', 'groupingOffers', 'category'].forEach((field) => {
    if (typeof req.body[field] === 'string') {
      try {
        req.body[field] = JSON.parse(req.body[field]);
      } catch (e) {
        // ignore parsing errors
      }
    }
  });

  // Coupons are mirrored into PromoCode after the event is saved, so reject a bad payload here —
  // otherwise the event persists while the coupon silently never reaches the promo collection.
  const couponError = validateEventCouponsPayload(req.body?.coupons);
  if (couponError) {
    return sendError(res, 400, couponError);
  }

  const {
    venueId,
    venueName,
    location,
    internalNotes,
    adminNotes,
    venueNotes,
    pricingType,
    price,
    rules,
    category,
    description,
    tagline,
    title,
    groupingOffers,
    questionnaire,
    coupons,
    highlights,
    visibility,
    termsAccepted,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = req.body || {};

  if (termsAccepted !== true && termsAccepted !== 'true') {
    return sendError(res, 400, 'You must accept the Terms and Conditions to host an event.');
  }

  if (req.user?.role !== 'admin') {
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      // Allow free orders if order id starts with free_event_order
      if (!razorpay_order_id || !razorpay_order_id.startsWith('free_event_order_')) {
        return sendError(res, 400, 'Payment details are required to create an event.');
      }
    } else {
      const isValid = razorpayService.verifyPaymentSignature(
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      );
      if (!isValid) {
        return sendError(res, 400, 'Invalid payment signature.');
      }
    }
  }

  const normalizedData = normalizeEventPayload(req.body || {});

  const venueResolution = await resolveEventVenueLink({ venueId, venueName, location });
  if (venueResolution.error) {
    return sendError(res, venueResolution.error.status, venueResolution.error.message);
  }

  const normalizedVenueId = venueResolution.normalizedVenueId;
  const venueValidationError = validateEventVenuePayload({
    normalizedVenueId,
    venueName,
    location,
  });
  if (venueValidationError) {
    return sendError(res, 400, venueValidationError);
  }

  if (title) {
    const recentDuplicate = await Event.findOne({
      hostId,
      title: { $regex: new RegExp(`^${escapeRegex(String(title).trim())}$`, 'i') },
      createdAt: { $gte: new Date(Date.now() - 15000) },
    });
    if (recentDuplicate) {
      const populated = await Event.findById(recentDuplicate._id).populateForType('admin');
      return success(res, 201, 'Event created and pending approval', formatEventForClient(populated));
    }
  }

  const newEvent = new Event({
    ...normalizedData,
    title,
    tagline: tagline || '',
    description,
    category: Array.isArray(category) ? category : category ? [category] : [],
    pricingType: pricingType || (Number(price) > 0 ? 'Paid' : 'Free'),
    price: Number(price) || 0,
    rules: rules || '',
    venueId: normalizedVenueId,
    venueName: getStringOrDefault(venueName),
    venueAddress: getStringOrDefault(req.body?.venueAddress),
    hostId,
    createdBy: hostId,
    remainingSeats: normalizedData.capacity,
    status: req.user?.role === 'admin' ? 'Approved' : 'Pending Approval',
    termsAccepted: true,
    platformFeePaymentId: razorpay_payment_id || null,
    venueApprovalStatus: req.user?.role === 'admin' ? 'Approved' : 'Pending',
    internalNotes: getStringOrDefault(internalNotes),
    adminNotes: getStringOrDefault(adminNotes),
    venueNotes: getStringOrDefault(venueNotes),
    groupingOffers: Array.isArray(groupingOffers) ? groupingOffers : [],
    questionnaire: typeof questionnaire === 'string' ? questionnaire : '',
    coupons: Array.isArray(coupons) ? coupons : [],
    highlights: Array.isArray(highlights) ? highlights : [],
    location: location || { search: '', fullAddress: '', city: '', state: '', postalCode: '' },
    visibility: visibility || 'public',
    source: deriveEventSource(req.user?.role),
  });

  await newEvent.save();

  if (razorpay_order_id) {
    try {
      const MasterData = require('../models/masterData');
      const feeConfig = await MasterData.findOne({ type: 'Config', value: 'EVENT_CREATION_FEE_INR' });
      const platformFee = feeConfig && !isNaN(Number(feeConfig.description)) ? Number(feeConfig.description) : 99;
      
      const PaymentTransaction = require('../models/paymentTransaction');
      const transactionStatus = (razorpay_order_id.startsWith('free_event_order_') || razorpay_payment_id) ? 'completed' : 'pending';

      await PaymentTransaction.create({
        user: hostId,
        amount: platformFee,
        finalAmount: platformFee,
        currency: 'INR',
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id || (razorpay_order_id.startsWith('free_event_order_') ? 'CREDIT_ONLY' : null),
        status: transactionStatus,
        type: 'event_creation',
        metadata: {
          eventId: newEvent._id,
        },
      });
    } catch (err) {
      logger.error(`Error saving event_creation payment transaction for event ${newEvent._id}:`, err);
    }
  }

  if (Array.isArray(req.body.coupons)) {
    await syncEventPromoCodes(newEvent._id, req.body.coupons);
  }

  const populated = await Event.findById(newEvent._id).populateForType('admin');

  void sendEventCreatedToHost(newEvent._id);

  if (newEvent.status === 'Approved') {
    const { scheduleEventLifecycleJobs } = require('../helper/eventAgendaHelper');
    void scheduleEventLifecycleJobs(newEvent);
  }

  invalidateEventCache();
  return success(res, 201, 'Event created and pending approval', formatEventForClient(populated));
});

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match event.location.city or linked venue address city (events often omit location.city). */
const buildEventCityFilter = async (city) => {
  const trimmed = String(city || '').trim();
  if (!trimmed  || trimmed.toLowerCase() === 'all') return null;

  const cityRegex = new RegExp(`^${escapeRegex(trimmed)}$`, 'i');
  const orClause = [{ 'location.city': cityRegex }];

  const addressIds = await Address.find({ city: cityRegex }).distinct('_id');
  if (addressIds.length > 0) {
    const venueIds = await Entity.find({
      address: { $in: addressIds },
      isDeleted: { $ne: true },
    }).distinct('_id');
    if (venueIds.length > 0) {
      orClause.push({ venueId: { $in: venueIds } });
    }
  }

  return { $or: orClause };
};

// Get all events with filters
exports.getEvents = asyncErrorHandler(async (req, res) => {
  const { venueId, category, hostId, city, page = 1, limit = 20 } = req.query;

  const cacheKey = `events_v3_${venueId || 'all'}_${category || 'all'}_${hostId || 'all'}_${city || 'all'}_${page}_${limit}`;

  const responseData = await getOrSetCache(eventCache, cacheKey, 60, async () => {
    let query = {
      isDeleted: false,
      visibility: { $in: ['public', 'invite_only'] },
      status: { $in: ['Approved', 'Completed'] },
    };

    if (venueId) query.venueId = venueId;
    if (category) query.category = { $in: [category] };
    if (hostId) query.hostId = hostId;

    const cityFilter = await buildEventCityFilter(city);
    if (cityFilter) {
      query = { $and: [query, cityFilter] };
    }

    const parsedPage = Number(page) || 1;
    const parsedLimit = Number(limit) || 20;
    const skip = (parsedPage - 1) * parsedLimit;

    const eventsQuery = Event.find(query).populateForType('public').sort({ startDateTime: 1 });

    const [events, total] = await Promise.all([
      parsedLimit > 0 ? eventsQuery.skip(skip).limit(parsedLimit) : [],
      Event.countDocuments(query),
    ]);

    const eventsWithPromos = await attachPromoCodesToEvents(events, {
      includeHiddenCoupons: false,
    });

    return {
      data: eventsWithPromos.map(formatEventForClient),
      count: events.length,
      pagination: {
        total,
        page: parsedPage,
        pages: parsedLimit > 0 ? Math.ceil(total / parsedLimit) : 1,
      },
    };
  });

  return success(res, 200, 'Events fetched successfully', responseData);
});

// Get single event by ID
exports.getEventById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  // Cache the public event lookup (60s TTL). Admin/host views bypass cache below.
  const publicEvent = await getOrSetCache(eventCache, `event_v2_${id}`, 60, async () => {
    const evt = await Event.findOne({
      _id: id,
      isDeleted: false,
      status: { $in: ['Approved', 'Completed'] },
    }).populateForType('public');
    return evt || null; // cache null to prevent repeated misses for non-existent IDs
  });

  if (publicEvent) {
    await syncEventRemainingSeats(publicEvent);
    const eventWithPromos = await attachPromoCodesToEvents(publicEvent, {
      includeHiddenCoupons: false,
    });
    const formatted = formatEventForClient(eventWithPromos);

    // Attach user's invite request status if logged in
    if (req.user?.user_id) {
      const userInvite = await EventInvite.findOne({
        eventId: id,
        userId: req.user.user_id,
      }).lean();
      if (userInvite) {
        formatted.userInvite = userInvite;
      }
    }

    return success(res, 200, 'Event fetched successfully', formatted);
  }

  const user = req.user;
  if (!user?.user_id) {
    return sendError(res, 404, 'Event not found');
  }

  // Admin/host/venue-manager path — always hits DB for fresh moderation data
  const managedEvent = await Event.findOne({
    _id: id,
    isDeleted: false,
  }).populateForType('admin');

  if (!managedEvent) {
    return sendError(res, 404, 'Event not found');
  }

  const uid = user.user_id.toString();
  const isAdmin = user.role === 'admin';
  const isHost = managedEvent.hostId?.toString() === uid;
  const venueId = managedEvent.venueId?.toString();
  const userEntityId = user.entity_id?.toString();
  const isVenueManager = user.role === 'entity_manager' && userEntityId && venueId === userEntityId;

  if (!(isAdmin || isHost || isVenueManager)) {
    return sendError(res, 404, 'Event not found');
  }

  await syncEventRemainingSeats(managedEvent);

  const eventWithPromos = await attachPromoCodesToEvents(managedEvent, {
    includeHiddenCoupons: true,
  });

  return success(
    res,
    200,
    'Event fetched successfully',
    formatEventForClient(eventWithPromos, { includeHiddenCoupons: true }),
  );
});

/**
 * Updates an event based on role permissions (Host vs Venue Manager).
 *
 * @route PUT /api/events/:id
 * @description
 * - Hosts: Can edit full details if the event is still Pending or Rejected. Editing reverts it to Pending Approval.
 * - Venue Managers: Can edit limited details (capacity, notes) for events hosted at their venue if pending venue review.
 * - Both roles use `normalizeEventPayload` to cleanly process incoming edits.
 */
// Update an Event
exports.updateEvent = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  // Parse arrays sent as JSON strings via FormData
  ['coupons', 'highlights', 'groupingOffers', 'category'].forEach((field) => {
    if (typeof req.body[field] === 'string') {
      try {
        req.body[field] = JSON.parse(req.body[field]);
      } catch (e) {
        // ignore parsing errors
      }
    }
  });

  const updateData = normalizeEventPayload(req.body || {});

  const event = await Event.findById(id);
  if (!event || event.isDeleted) {
    return sendError(res, 404, 'Event not found');
  }

  // Validated once here so every branch below (host / venue manager / admin) is covered before its
  // own `syncEventPromoCodes` call, which runs after the event has already been written.
  const couponError = validateEventCouponsPayload(req.body?.coupons);
  if (couponError) {
    return sendError(res, 400, couponError);
  }

  const userId = req.user?.user_id?.toString();
  const isAdmin = req.user?.role === 'admin';
  const isHost = event.hostId?.toString() === userId;
  const userEntityId = req.user?.entity_id?.toString();
  const isVenueManager =
    req.user?.role === 'entity_manager' &&
    userEntityId &&
    event.venueId?.toString() === userEntityId;

  if (!isAdmin && !isHost && !isVenueManager) {
    return sendError(res, 403, 'Not authorized to update this event');
  }

  if (isHost) {

    const {
      status: _ignoredStatus,
      isDeleted: _ignoredIsDeleted,
      internalNotes: _ignoredInternalNotes,
      hostId: _ignoredHostId,
      createdBy: _ignoredCreatedBy,
      venueId: requestedVenueId,
      source: _ignoredSource,
      capacity: hostCapacity,
      remainingSeats: _ignoredRemainingSeats,
      ...hostEditable
    } = updateData || {};

    const nextEventPatch = {
      ...hostEditable,
      visibility: hostEditable?.visibility || event.visibility || 'public',
    };

    if (Object.prototype.hasOwnProperty.call(updateData || {}, 'venueId')) {
      const venueResolution = await resolveEventVenueLink({
        venueId: requestedVenueId,
        venueName: hostEditable?.venueName,
        location: hostEditable?.location,
      });

      if (venueResolution.error) {
        return sendError(res, venueResolution.error.status, venueResolution.error.message);
      }

      nextEventPatch.venueId = venueResolution.normalizedVenueId;

      const venueValidationError = validateEventVenuePayload({
        normalizedVenueId: venueResolution.normalizedVenueId,
        venueName: hostEditable?.venueName ?? event.venueName,
        location: hostEditable?.location ?? event.location,
      });
      if (venueValidationError) {
        return sendError(res, 400, venueValidationError);
      }
    }

    if (hostCapacity !== undefined) {
      if (hostCapacity !== event.capacity) {
        const bookedSeats = await getConfirmedBookedSeats(id);
        if (hostCapacity < bookedSeats) {
          return sendError(res, 400, `Capacity cannot be reduced below the number of currently booked seats (${bookedSeats}).`);
        }
        nextEventPatch.capacity = hostCapacity;
        nextEventPatch.remainingSeats = hostCapacity - bookedSeats;
      }
    }

    // Admin can update any field (including moderation state/internal notes) via this route.
    // For approve/reject flows, prefer the dedicated `/api/admin/events/:id/approve|reject` endpoints.

    const updatedEvent = await Event.findByIdAndUpdate(
      id,
      { $set: nextEventPatch },
      { new: true, runValidators: true },
    ).populateForType('admin');

    if (Array.isArray(req.body?.coupons)) {
      await syncEventPromoCodes(id, req.body.coupons);
    }

    // Notify attendees and host about the update
    void sendEventUpdatedNotifications(id);

    invalidateEventCache();
    return success(
      res,
      200,
      'Event updated successfully',
      formatEventForClient(updatedEvent, { includeHiddenCoupons: true }),
    );
  }

  if (isVenueManager && !isAdmin) {
    if (isEventPast(event)) {
      return sendError(res, 400, 'Past events cannot be edited');
    }

    if (event.status !== 'Pending Approval' || event.venueApprovalStatus !== 'Pending') {
      return sendError(res, 403, 'Only pending venue review requests can be edited');
    }

    const registrationsCount = await EventRegistration.countDocuments({ eventId: id });
    if (registrationsCount > 0) {
      return sendError(res, 403, 'Event cannot be edited after registrations have been made');
    }

    const {
      status: _ignoredStatus,
      isDeleted: _ignoredIsDeleted,
      internalNotes: _ignoredInternalNotes,
      adminNotes: _ignoredAdminNotes,
      hostId: _ignoredHostId,
      createdBy: _ignoredCreatedBy,
      venueId: _ignoredVenueId,
      source: _ignoredSource,
      venueApprovalStatus: _ignoredVenueApprovalStatus,
      remainingSeats: _ignoredRemainingSeats,
      ...venueEditable
    } = updateData || {};

    const nextEventPatch = {
      ...venueEditable,
      status: 'Pending Approval',
      venueApprovalStatus: 'Pending',
      visibility: venueEditable?.visibility || event.visibility || 'public',
    };

    if (Object.prototype.hasOwnProperty.call(updateData || {}, 'venueNotes')) {
      nextEventPatch.venueNotes = getStringOrDefault(updateData.venueNotes, event.venueNotes);
    }

    if (Object.prototype.hasOwnProperty.call(updateData || {}, 'capacity')) {
      nextEventPatch.capacity = updateData.capacity;
      nextEventPatch.remainingSeats = updateData.capacity;
    }

    const updatedEvent = await Event.findByIdAndUpdate(
      id,
      { $set: nextEventPatch },
      { new: true, runValidators: true },
    ).populateForType('admin');

    if (Array.isArray(req.body?.coupons)) {
      await syncEventPromoCodes(id, req.body.coupons);
    }

    invalidateEventCache();
    return success(
      res,
      200,
      'Event updated for venue review',
      formatEventForClient(updatedEvent, { includeHiddenCoupons: true }),
    );
  }

  // Admin updates usually happen via adminEventController.js, but handled here just in case.
  const updatedEvent = await Event.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: true },
  ).populateForType('admin');

  if (Array.isArray(req.body?.coupons)) {
    await syncEventPromoCodes(id, req.body.coupons);
  }

  invalidateEventCache();
  return success(
    res,
    200,
    'Event updated successfully',
    formatEventForClient(updatedEvent, { includeHiddenCoupons: true }),
  );
});

// Removed local syncEventPromoCodes and attachPromoCodesToEvents
/**
 * Registers the user for an event, handling transaction seats and price validation.
 *
 * @route POST /api/events/:id/register
 * @description
 * Wraps the seat reservation and registration persistence inside a MongoDB Session Transaction.
 * Only successfully commits if capacity holds.
 * If registration succeeds and `sendJoinEmail: true` is passed, `maybeNotifyEventJoin` fires an SES confirmation.
 */
// Register for an Event
exports.registerForEvent = asyncErrorHandler(async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { id: eventId } = req.params;
    const {
      bookedSeats = 1,
      paymentMethod = '',
      couponCode = '',
      ticketCategory = '',
      ticketTierId = null,
    } = req.body;
    const userId = req.user.user_id;

    const result = await session.withTransaction(async (session) => {
      const event = await Event.findById(eventId).session(session);
      const joinUser = await resolveEventJoinUser({
        requestUser: req.user,
        userId,
        session,
      });

      // Profile completion check bypassed for events
      if (!event || event.isDeleted) {
        throw new Error('Event not found');
      }

      ensureEventJoinEligibility({
        event,
        user: joinUser,
        userId,
      });

      if (event.isVipOnly) {
        const activeSub = await subscriptionService.getActiveSubscription(userId, 'User');
        if (!activeSub || !activeSub.plan || activeSub.plan.tier < 3) {
          throw new Error('This event is restricted to VIP members. Please upgrade your subscription to join.');
        }
      }

      if (event.visibility === 'invite_only' && Number(bookedSeats) > 1) {
        throw new Error('Invite-only events are restricted to 1 seat per invite.');
      }

      const pricing = await calculateEventPrice(event, bookedSeats, {
        couponCode,
        session,
        userId,
        ticketCategory,
        ticketTierId,
      });
      const { amount, bookedSeats: normalizedBookedSeats } = pricing;

      if (event.status !== 'Approved') {
        throw new Error('Event is not open for registration');
      }

      // Invite-only gate: require an accepted invite
      if (event.visibility === 'invite_only') {
        const userEmail = joinUser.email ? String(joinUser.email).trim().toLowerCase() : '';
        const hasInvite = await EventInvite.hasAcceptedInvite(eventId, userEmail);
        if (!hasInvite) {
          throw new Error(
            'This is an invite-only event. You need an accepted invitation to register.',
          );
        }
      } else if (event.visibility !== 'public') {
        throw new Error('Event is not open for registration');
      }

      if (event.remainingSeats < normalizedBookedSeats) {
        throw new Error('Not enough seats available');
      }

      // Check if user is already registered to avoid duplicates if required, or allow multiple
      const existingRegistration = await EventRegistration.findOne({ eventId, userId }).session(
        session,
      );
      if (existingRegistration) {
        throw new Error(
          'User is already registered for this event. Please update your existing booking if needed.',
        );
      }

      let paymentStatus = 'Free';
      if (amount > 0) {
        throw new Error('This event requires online payment. Please use the checkout flow.');
      }

      // Atomic Seat Reservation
      await reserveEventSeats(event, normalizedBookedSeats, session);

      const registration = new EventRegistration({
        eventId,
        userId,
        bookedSeats: normalizedBookedSeats,
        totalAmount: amount,
        seatPrice: pricing.seatPrice,
        subtotal: pricing.subtotal,
        vipDiscount: pricing.vipDiscount || 0,
        couponCode: pricing.couponCode,
        couponDiscount: pricing.couponDiscount,
        groupOfferPeople: pricing.groupOfferPeople,
        // Persist the tier the price was RESOLVED from, not the raw request value — otherwise a
        // category that matched no tier would be stored alongside a price it never produced.
        ticketTierId: pricing.ticketTierId,
        ticketCategory: pricing.ticketCategory || 'General',
        paymentMethod,
        paymentStatus,
        paidAmount: paymentStatus === 'Paid' || paymentStatus === 'Free' ? amount : 0,
        joinedStatus: 'Confirmed',
      });

      await registration.save({ session });

      // Re-fetch registration to populate with event data (must happen within transaction if using its result)
      const populatedReg = await EventRegistration.findById(registration._id)
        .populate('event')
        .session(session);

      logger.info(
        `[EVENT_REGISTER] User: ${userId} | Event: ${eventId} | SeatsBooked: ${normalizedBookedSeats} | RemainingSeats: ${event.remainingSeats}`,
      );

      return {
        success: true,
        message: 'Registered successfully',
        data: { registration: populatedReg },
      };
    });

    const populatedReg = await EventRegistration.findById(result.data.registration._id).populate(
      'event',
    );

    const qrData = JSON.stringify({ registrationId: populatedReg._id, eventId });
    const qrCodeBase64 = await qrcode.toDataURL(qrData);

    logger.info(
      `[EVENT_REGISTER] User: ${userId} | Event: ${eventId} | SeatsBooked: ${result.data.registration.bookedSeats}`,
    );

    const responseResult = {
      success: true,
      message: 'Registered successfully',
      sendJoinEmail: true,
      data: { registration: populatedReg, qrCodeBase64 },
    };
    success(res, 201, responseResult.message, {
      sendJoinEmail: responseResult.sendJoinEmail,
      data: responseResult.data
    });
    maybeNotifyEventJoin(responseResult, req.user?.user_id);
    invalidateEventCache();
  } catch (error) {
    const message = String(error?.message || '').toLowerCase();
    if (
      message.includes('only working professionals') ||
      message.includes('cannot join your own event')
    ) {
      return sendError(res, 403, error.message);
    }
    if (
      error?.code === 11000 ||
      message.includes('duplicate') ||
      message.includes('seats') ||
      message.includes('not open') ||
      message.includes('already')
    ) {
      return sendError(res, 400, error.message);
    }
    next(error);
  } finally {
    await session.endSession();
  }
});

// Get User's Events
exports.getMyEvents = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  // console.log(`[getMyEvents] Fetching events for userId: ${userId}`);

  const hostedEvents = await Event.find({ hostId: userId, isDeleted: false })
    .populateForType('admin')
    .sort({ startDateTime: 1 });
  // console.log(`[getMyEvents] Found ${hostedEvents.length} hosted events for user ${userId}`);

  await Promise.all(hostedEvents.map((event) => syncEventRemainingSeats(event)));

  const registrations = await EventRegistration.find({ userId })
    .populate({
      path: 'event',
      match: { isDeleted: false },
      populate: [
        {
          path: 'venue',
          select: 'name address location images keyHighlights status activity_status audit_status',
          populate: {
            path: 'address',
            select: 'formattedAddress street city state pincode country',
          },
        },
        { path: 'host', select: 'name email profile_img' },
      ],
    })
    .sort({ createdAt: -1 });

  await Promise.all(
    registrations
      .map((reg) => reg.event)
      .filter(Boolean)
      .map((event) => syncEventRemainingSeats(event)),
  );

  const joinedEvents = registrations
    .filter((reg) => reg.event != null)
    .map((reg) => ({
      ...formatEventForClient(reg.event),
      joinedStatus: reg.joinedStatus,
      bookedSeats: reg.bookedSeats,
      totalAmount: reg.totalAmount,
      paymentMethod: reg.paymentMethod,
      paymentStatus: reg.paymentStatus,
      registrationId: reg._id,
    }));

  return success(res, 200, "User's events fetched successfully", {
    hosted: hostedEvents.map((e) => formatEventForClient(e, { includeHiddenCoupons: true })),
    joined: joinedEvents,
  });
});

exports.requestEventChange = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { sections = '', requestedFields = [], images = [] } = req.body || {};
  const userId = req.user?.user_id;

  const event = await Event.findById(eventId);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(userId)) {
    return sendError(res, 403, 'Only the event host can request changes');
  }

  if (event.status !== 'Approved') {
    return sendError(res, 400, 'Change requests are available only for approved events');
  }

  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot request changes');

  const normalizedRequestedFields = Array.isArray(requestedFields)
    ? requestedFields
        .map((field) => ({
          key: String(field?.key || '').trim(),
          label: String(field?.label || '').trim(),
          value: String(field?.value || '').trim(),
        }))
        .filter((field) => field.key && field.label && field.value)
    : [];

  const normalizedImages = Array.isArray(images) ? images.filter(Boolean) : [];

  if (!normalizedRequestedFields.length && !normalizedImages.length) {
    return sendError(res, 400, 'Please provide at least one requested field or image');
  }

  event.changeRequest = {
    status: 'pending',
    requestedBy: userId,
    requestedAt: new Date(),
    sections: Array.isArray(sections)
      ? sections
          .map((s) => String(s || '').trim())
          .filter(Boolean)
          .join(', ')
      : String(sections || '').trim(),
    details: normalizedRequestedFields.map((f) => `${f.label}: ${f.value}`).join('\n'),
    requestedFields: normalizedRequestedFields,
    images: normalizedImages,
    resolvedAt: null,
  };

  await event.save();

  const admins = await User.find({ role: 'admin', isDeleted: false }).select('_id');
  const msg = `${event.title} has a new change request.`;

  await Promise.all(
    admins.map((admin) =>
      createAndQueueNotification(
        admin._id,
        NOTIFICATION_TYPES.GENERAL,
        'general_notification',
        { message: msg },
        'Event change request',
        msg,
        { eventId: event._id.toString(), url: `/events/${event._id.toString()}` },
      ),
    ),
  );

  void sendEventChangeRequestToAdmins(eventId, event.changeRequest);

  const populated = await Event.findById(eventId).populateForType('admin');

  return success(res, 200, 'Change request sent', formatEventForClient(populated));
});

exports.getVenuePendingEvents = asyncErrorHandler(async (req, res) => {
  const { user_id: userId, role: userRole, entity_id: userEntityId } = req.user;

  if (userRole !== 'entity_manager') return sendError(res, 403, 'Unauthorized');
  if (!userEntityId) return sendError(res, 400, 'Entity manager must have an entity');

  const { page = 1, limit = 50 } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const query = {
    venueId: userEntityId,
    isDeleted: false,
    status: { $in: ['Pending Approval', 'Approved'] },
    venueApprovalStatus: { $ne: 'Rejected' },
  };

  const [events, total] = await Promise.all([
    Event.find(query)
      .populateForType('admin')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    Event.countDocuments(query),
  ]);

  return success(res, 200, 'Venue pending events fetched', {
    data: events.map(formatEventForClient),
    count: events.length,
    pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) },
  });
});

exports.approveVenueEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { venueNotes, visibility } = req.body || {};
  const { role: userRole, entity_id: userEntityId } = req.user;

  if (userRole !== 'entity_manager') return sendError(res, 403, 'Unauthorized');

  const event = await Event.findOne({ _id: eventId, isDeleted: false });
  if (!event || String(event.venueId) !== String(userEntityId))
    return sendError(res, 404, 'Event not found');

  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be approved');
  if (event.status !== 'Pending Approval') return sendError(res, 400, 'Event not pending');

  event.venueApprovalStatus = 'Approved';
  event.visibility = visibility || event.visibility || 'public';
  if (venueNotes) event.venueNotes = venueNotes;

  await event.save();

  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, {
    decision: 'approved',
    source: 'venue',
    pendingAdminReview: true,
    notes: venueNotes || '',
  });

  invalidateEventCache();
  return success(res, 200, 'Venue approved event', formatEventForClient(updated));
});

exports.rejectVenueEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { venueNotes } = req.body || {};
  const { role: userRole, entity_id: userEntityId } = req.user;

  if (userRole !== 'entity_manager') return sendError(res, 403, 'Unauthorized');

  const event = await Event.findOne({ _id: eventId, isDeleted: false });
  if (!event || String(event.venueId) !== String(userEntityId))
    return sendError(res, 404, 'Event not found');

  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be rejected');
  if (event.status !== 'Pending Approval') return sendError(res, 400, 'Event not pending');

  event.venueApprovalStatus = 'Rejected';
  event.status = 'Rejected';
  event.visibility = 'private';
  if (venueNotes) event.venueNotes = venueNotes;

  await event.save();

  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, {
    decision: 'rejected',
    source: 'venue',
    notes: venueNotes || '',
  });

  invalidateEventCache();
  return success(res, 200, 'Event rejected', formatEventForClient(updated));
});

exports.calculateEventPrice = asyncErrorHandler(async (req, res) => {
  const {
    eventId,
    bookedSeats = 1,
    couponCode = '',
    ticketCategory = '',
    ticketTierId = null,
  } = req.body;
  const userId = req.user?.user_id;
  const event = await Event.findById(eventId);
  const joinUser = await resolveEventJoinUser({ requestUser: req.user, userId });

  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  try {
    ensureEventJoinEligibility({ event, user: joinUser, userId });
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('only working professionals') || msg.includes('cannot join your own event'))
      return sendError(res, 403, error.message);
    return sendError(res, 400, error.message);
  }

  if (event.status !== 'Approved') return sendError(res, 400, 'Event not available');

  if (event.visibility === 'invite_only' && Number(bookedSeats) > 1) {
    return sendError(res, 400, 'Invite-only events are restricted to 1 seat per invite.');
  }

  const pricing = await calculateEventPrice(event, bookedSeats, {
    couponCode,
    userId,
    ticketCategory,
    ticketTierId,
  });
  return success(res, 200, 'Pricing calculated successfully', pricing);
});

exports.createEventPaymentOrder = asyncErrorHandler(async (req, res) => {
  const {
    eventId,
    bookedSeats = 1,
    couponCode = '',
    ticketCategory = '',
    ticketTierId = null,
  } = req.body;
  // Event pricing is computed in rupees and converted at the Razorpay boundary; accepting a
  // client-supplied currency would mislabel the transaction against an INR amount.
  const currency = 'INR';
  const userId = req.user?.user_id;
  const joinUser = await resolveEventJoinUser({ requestUser: req.user, userId });

  if (String(joinUser?.role || '').toLowerCase() !== 'professional')
    return sendError(res, 403, 'Only professionals can join');

  const event = await Event.findById(eventId);
  if (!event) return sendError(res, 404, 'Event not found');

  const existingRegistration = await EventRegistration.findOne({ eventId, userId });
  if (existingRegistration) {
    return sendError(res, 400, 'You are already registered for this event.');
  }

  try {
    ensureEventJoinEligibility({ event, user: joinUser, userId });
  } catch (error) {
    return sendError(res, 400, error.message);
  }

  if (event.status !== 'Approved') return sendError(res, 400, 'Event not available');

  if (event.visibility === 'invite_only' && Number(bookedSeats) > 1) {
    return sendError(res, 400, 'Invite-only events are restricted to 1 seat per invite.');
  }

  const pricing = await calculateEventPrice(event, bookedSeats, {
    couponCode,
    userId,
    ticketCategory,
    ticketTierId,
  });
  const { amount, bookedSeats: normalizedBookedSeats } = pricing;

  const usedSeats = await getConfirmedBookedSeats(eventId);
  if (Math.max(Number(event.capacity || 0) - usedSeats, 0) < normalizedBookedSeats)
    return sendError(res, 400, 'Not enough seats');

  let order;

  if (amount > 0) {
    order = await razorpayService.createRazorpayOrder(amount, currency);
  } else {
    order = { id: `order_free_${Date.now()}`, amount: 0, currency, status: 'captured' };
  }

  const transaction = new PaymentTransaction({
    user: userId,
    amount,
    finalAmount: amount,
    currency,
    orderId: order.id,
    // Always born pending — only the finalizer may complete a transaction, and it is the only
    // place that checks whether money actually arrived.
    status: 'pending',
    type: 'event_registration',
    metadata: {
      eventId,
      bookedSeats: normalizedBookedSeats,
      seatPrice: pricing.seatPrice,
      subtotal: pricing.subtotal,
      couponCode: pricing.couponCode,
      couponDiscount: pricing.couponDiscount,
      groupOfferPeople: pricing.groupOfferPeople,
      // Snapshot of the tier this price was derived from, so verification re-prices against the
      // same tier instead of falling back to ticketTiers[0].
      ticketTierId: pricing.ticketTierId,
      ticketCategory: pricing.ticketCategory,
    },
  });
  await transaction.save();

  if (amount > 0) {
    // Mirrors the booking flow: if the browser never comes back and the webhook is missed, this
    // job finalizes or refunds the captured payment. Lazily required — agendaManager pulls in
    // the job modules, so a top-level import here is circular.
    try {
      const { agenda } = require('../agenda/agendaManager');
      if (agenda) {
        await agenda.schedule('in 15 minutes', 'recover_payment', {
          transactionId: transaction._id,
        });
      }
    } catch (agendaErr) {
      logger.error(
        `[Agenda] Failed to schedule recover_payment for event transaction ${transaction._id}: ${agendaErr.message}`,
      );
    }
  }

  res
    .status(200)
    .json({ success: true, order, transactionId: transaction._id, finalAmount: amount });
});

/**
 * Verifies an event payment and creates the registration.
 *
 * Thin wrapper over `finalizeEventTransaction`, which is the single authority for turning a
 * captured payment into a confirmed registration (shared with the Razorpay redirect callback,
 * the webhook fallback and the recovery job). This endpoint previously carried its own copy of
 * that logic, whose payment checks were conditional on request-body fields — omitting them
 * skipped verification entirely and issued a Paid, Confirmed ticket for free.
 *
 * @route POST /api/events/payment/verify-and-register
 * @access Private (Professionals)
 */
exports.verifyEventPaymentAndRegister = asyncErrorHandler(async (req, res) => {
  const { orderId, paymentId, signature, transactionId } = req.body || {};
  const userId = req.user?.user_id;

  if (!userId) return sendError(res, 401, 'User not authenticated');
  if (!transactionId) return sendError(res, 400, 'transactionId is required');

  const { finalizeEventTransaction } = require('../services/eventFinalizationService');
  const result = await finalizeEventTransaction(transactionId, {
    orderId,
    paymentId,
    signature,
    actorUserId: userId,
  });

  if (!result.success) {
    return sendError(res, 400, result.reason || 'Could not complete event registration');
  }

  return success(res, 200, result.isDuplicate ? 'Already registered' : 'Event registration completed successfully', {
    sendJoinEmail: !result.isDuplicate,
    data: {
      registration: result.registration,
      qrCodeBase64: result.qrCodeBase64,
    },
  });
});

exports.addEventHighlights = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { highlights } = req.body;
  if (!Array.isArray(highlights)) return sendError(res, 400, 'Highlights must be an array');

  const event = await Event.findOne({ _id: id, isDeleted: false });
  if (!event) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(req.user.user_id) && req.user.role !== 'admin')
    return sendError(res, 403, 'Unauthorized');

  if (!isEventPast(event)) return sendError(res, 400, 'Event not finished');

  event.highlights = [...new Set([...(event.highlights || []), ...highlights])];
  await event.save();

  return success(res, 200, 'Highlights added successfully', { highlights: event.highlights });
});

exports.exportRegistrations = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { startDate, endDate } = req.query;

  const event = await Event.findById(id);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(req.user.user_id) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Unauthorized');
  }

  const query = { eventId: id };
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const registrations = await EventRegistration.find(query)
    .populate('user', 'name email contact_no company designation')
    .sort({ createdAt: -1 });

  const fields = [
    'Name',
    'Email',
    'Phone',
    'Company',
    'Designation',
    'Booked Seats',
    'Paid Amount',
    'Payment Status',
    'Registration Date',
  ];
  const data = registrations.map((reg) => ({
    Name: reg.user?.name || 'N/A',
    Email: reg.user?.email || 'N/A',
    Phone: reg.user?.contact_no || 'N/A',
    Company: reg.user?.company || 'N/A',
    Designation: reg.user?.designation || 'N/A',
    'Booked Seats': reg.bookedSeats,
    'Paid Amount': reg.paidAmount,
    'Payment Status': reg.paymentStatus,
    'Registration Date': reg.createdAt.toISOString(),
  }));

  const parser = new Parser({ fields });
  const csv = parser.parse(data);

  res.header('Content-Type', 'text/csv');
  res.attachment(`event_${id}_registrations.csv`);
  return res.send(csv);
});

exports.broadcastEvent = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const event = await Event.findById(id);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(req.user.user_id) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Unauthorized');
  }

  if (!event.allowBroadcast) {
    return sendError(res, 400, 'Broadcasts are disabled for this event');
  }

  const pastEvents = await Event.find({ hostId: event.hostId, _id: { $ne: id } }).select('_id');
  const pastEventIds = pastEvents.map((e) => e._id);

  const pastRegistrations = await EventRegistration.find({
    eventId: { $in: pastEventIds },
    joinedStatus: 'Confirmed',
  }).select('userId');
  const pastUserIds = [...new Set(pastRegistrations.map((r) => r.userId.toString()))];

  const usersToBroadcast = await User.find({
    _id: { $in: pastUserIds },
    $or: [
      { 'notificationPreferences.notificationTypes.eventBroadcasts': true },
      { 'notificationPreferences.notificationTypes.eventBroadcasts': { $exists: false } }
    ],
  });

  const msg = `New Event: ${event.title} is happening soon!`;

  await Promise.all(
    usersToBroadcast.map((user) =>
      createAndQueueNotification(
        user._id,
        NOTIFICATION_TYPES.GENERAL,
        'general_notification',
        { message: msg },
        'Event Broadcast',
        msg,
        { eventId: event._id.toString(), url: `/events/${event._id.toString()}` },
      ),
    ),
  );

  const { sendEventBroadcastEmail } = require('../helper/eventEmailHelper');
  if (typeof sendEventBroadcastEmail === 'function') {
    await sendEventBroadcastEmail(event, usersToBroadcast);
  }

  return success(res, 200, `Broadcast sent to ${usersToBroadcast.length} past attendees.`);
});

// ═══════════════════════════════════════════════════════════════
//   INVITE-ONLY EVENT MANAGEMENT
// ═══════════════════════════════════════════════════════════════

/**
 * Helper to auto-register a user for a free event.
 * Handles checking existing registrations, capacity, reserving seats,
 * generating QR codes, and sending confirmation emails.
 */
async function autoRegisterForFreeEvent(event, user) {
  let autoRegistered = false;
  let registrationData = null;
  let qrCodeBase64 = null;
  const eventId = event._id;

  if (event.pricingType !== 'Free' && Number(event.price) !== 0) {
    return { autoRegistered, registrationData, qrCodeBase64 };
  }

  // Check if already registered
  const existingRegistration = await EventRegistration.findOne({
    eventId,
    userId: user._id,
  });

  if (existingRegistration) {
    logger.info(`[AUTO_REGISTER] User ${user._id} already registered for event ${eventId}`);
  } else if (event.remainingSeats < 1) {
    logger.warn(`[AUTO_REGISTER] No seats available for event ${eventId}, skipping auto-register`);
  } else {
    // Auto-register within a transaction for atomic seat reservation
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async (session) => {
        const freshEvent = await Event.findById(eventId).session(session);
        if (!freshEvent || freshEvent.remainingSeats < 1) {
          throw new Error('No seats available');
        }

        const registration = new EventRegistration({
          eventId,
          userId: user._id,
          bookedSeats: 1,
          totalAmount: 0,
          seatPrice: 0,
          subtotal: 0,
          paymentMethod: '',
          paymentStatus: 'Free',
          paidAmount: 0,
          joinedStatus: 'Confirmed',
        });

        await registration.save({ session });
        await reserveEventSeats(freshEvent, 1, session);

        registrationData = registration;
      });

      // Post-transaction: generate QR and send confirmation email
      if (registrationData) {
        autoRegistered = true;
        const populatedReg = await EventRegistration.findById(registrationData._id).populate(
          'event',
        );

        const qrData = JSON.stringify({ registrationId: populatedReg._id, eventId });
        qrCodeBase64 = await qrcode.toDataURL(qrData);

        logger.info(`[AUTO_REGISTER] Auto-registered user ${user._id} for free event ${eventId}`);

        // Fire confirmation email with QR asynchronously
        const responseResult = {
          success: true,
          sendJoinEmail: true,
          data: { registration: populatedReg, qrCodeBase64 },
        };
        maybeNotifyEventJoin(responseResult, user._id);
        invalidateEventCache();
      }
    } catch (err) {
      logger.error(`[AUTO_REGISTER] Auto-registration failed for ${user.email}: ${err.message}`);
    } finally {
      await session.endSession();
    }
  }

  return { autoRegistered, registrationData, qrCodeBase64 };
}

/**
 * Send invitations for an invite-only event.
 * Creates invite records with crypto tokens and fires personalized emails.
 *
 * @route POST /api/events/:id/invites
 * @access Host / Admin
 */
exports.sendEventInvites = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { emails = [] } = req.body;
  const userId = req.user.user_id;

  if (!Array.isArray(emails) || emails.length === 0) {
    return sendError(res, 400, 'Please provide at least one email address.');
  }

  const event = await Event.findById(eventId);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  // Only host or admin can send invites
  if (String(event.hostId) !== String(userId) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Only the event host or admin can send invitations.');
  }

  if (event.visibility !== 'invite_only') {
    return sendError(res, 400, 'Invitations can only be sent for invite-only events.');
  }

  const inviter = await User.findById(userId).select('name email').lean();
  const inviterName = inviter?.name || 'Event Host';

  const hostUser = await User.findById(event.hostId).select('email').lean();
  const hostEmail = hostUser?.email?.toLowerCase().trim();

  const expiresAt = event.endDateTime || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // fallback 30 days

  const results = { sent: [], skipped: [], errors: [] };

  for (const rawEmail of emails) {
    const email = String(rawEmail || '')
      .trim()
      .toLowerCase();
    if (!email || !email.includes('@')) {
      results.errors.push({ email: rawEmail, reason: 'Invalid email format' });
      continue;
    }

    if (email === hostEmail) {
      results.skipped.push({ email, reason: 'Host cannot invite themselves' });
      continue;
    }

    try {
      // Check for existing invite
      const existing = await EventInvite.findOne({ eventId, email });
      if (existing) {
        if (existing.status === 'requested') {
          // Special handling for requested invites on free events: auto-register immediately
          const isFreeEvent = event.pricingType === 'Free' || Number(event.price) === 0;
          if (isFreeEvent) {
            let user = await User.findOne({ email });
            if (user) {
              existing.status = 'accepted';
              existing.acceptedAt = new Date();
              await existing.save();

              const { autoRegistered } = await autoRegisterForFreeEvent(event, user);
              if (autoRegistered) {
                results.sent.push(email); // Count as sent/processed successfully
              } else {
                results.errors.push({ email, reason: 'Failed to auto-register' });
              }
              continue; // Skip the regular pending -> email flow
            }
          }
        }

        if (
          existing.status === 'revoked' ||
          existing.status === 'expired' ||
          existing.status === 'requested'
        ) {
          // Re-activate revoked/expired invites or approve requested invites

          if (existing.status === 'requested') {
            // For paid events: if requested, they intend to join. Move directly to accepted.
            existing.status = 'accepted';
            existing.acceptedAt = new Date();
            await existing.save();
            await sendEventInviteApprovedEmail(eventId, existing);
            results.sent.push(email);
          } else {
            // For revoked/expired or manual invites: require acceptance
            existing.status = 'pending';
            existing.token = crypto.randomBytes(32).toString('hex');
            existing.expiresAt = expiresAt;
            existing.acceptedAt = null;
            existing.declinedAt = null;
            await existing.save();
            await sendEventInviteEmail(eventId, existing, inviterName);
            results.sent.push(email);
          }
        } else {
          results.skipped.push({ email, reason: `Already invited (${existing.status})` });
        }
        continue;
      }

      const invite = await EventInvite.create({
        eventId,
        email,
        invitedBy: userId,
        token: crypto.randomBytes(32).toString('hex'),
        expiresAt,
      });

      await sendEventInviteEmail(eventId, invite, inviterName);
      results.sent.push(email);
    } catch (err) {
      logger.error(`[EVENT_INVITE] Failed to create invite for ${email}:`, err);
      results.errors.push({ email, reason: err.message });
    }
  }

  return success(
    res,
    200,
    `Invitations processed: ${results.sent.length} sent, ${results.skipped.length} skipped.`,
    {
      data: results,
    },
  );
});

/**
 * Accept an event invitation via token.
 *
 * @route POST /api/events/:id/invites/accept
 * @body  { token: string }
 * @access Public (token-based auth)
 */
exports.acceptEventInvite = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { token } = req.body;

  if (!token) return sendError(res, 400, 'Invitation token is required.');

  const invite = await EventInvite.findValidByToken(token);
  if (!invite) return sendError(res, 404, 'Invalid or expired invitation.');

  if (String(invite.eventId) !== String(eventId)) {
    return sendError(res, 400, 'Invitation does not match this event.');
  }

  const event = await Event.findById(eventId);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found.');

  // ── 1. Find or create user by invite email ──
  const normalizedEmail = String(invite.email).trim().toLowerCase();
  let user = await User.findOne({ email: normalizedEmail });
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    const randomPassword = crypto.randomBytes(16).toString('hex');
    const hashedPassword = await bcrypt.hash(randomPassword, 10);
    const derivedName = normalizedEmail.split('@')[0];

    user = await User.create({
      name: derivedName,
      email: normalizedEmail,
      password: hashedPassword,
      passwordSetByUser: false,
      role: 'professional',
      isVerified: true,
      isNewUser: true,
      isLead: true,
      leadSource: 'Event Invite',
    });

    logger.info(`[EVENT_INVITE_ACCEPT] Auto-created account for ${normalizedEmail}`);
  }

  // ── 2. Mark invite as accepted ──
  invite.status = 'accepted';
  invite.acceptedAt = new Date();
  await invite.save();

  // ── 3. Generate JWT tokens for auto-login ──
  const jwtPayload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    entity_id: user.entity_id || null,
    isOtpAuth: true,
  };

  const accessToken = jwt.sign(jwtPayload, process.env.JWT_SECRET, {
    expiresIn: '1d',
    algorithm: 'HS256',
  });
  const refreshToken = jwt.sign(jwtPayload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: '60d',
    algorithm: 'HS256',
  });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  // ── 4. Auto-register for FREE events ──
  const { autoRegistered, registrationData, qrCodeBase64 } = await autoRegisterForFreeEvent(
    event,
    user,
  );

  // ── 5. Build response ──
  const userResponse = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isNewUser: user.isNewUser,
    profileComplete: false,
    hasPasswordSet: user.passwordSetByUser !== false,
  };

  const responseData = {
    email: invite.email,
    eventId: invite.eventId,
    isNewUser,
    autoRegistered,
  };

  if (autoRegistered && registrationData) {
    responseData.registration = registrationData;
    responseData.qrCodeBase64 = qrCodeBase64;
  }

  return success(
    res,
    200,
    autoRegistered
      ? 'Invitation accepted and you are registered for the event! Check your email for your confirmation with QR pass.'
      : 'Invitation accepted successfully. You can now register for this event.',
    {
      accessToken,
      refreshToken,
      user: userResponse,
      data: responseData,
    },
  );
});

/**
 * List invitations for an event (host/admin view).
 *
 * @route GET /api/events/:id/invites
 * @access Host / Admin
 */
exports.getEventInvites = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const userId = req.user.user_id;

  const event = await Event.findById(eventId).select('hostId').lean();
  if (!event) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(userId) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Only the event host or admin can view invitations.');
  }

  const invites = await EventInvite.find({ eventId })
    .select(
      'email status token createdAt acceptedAt declinedAt expiresAt userNote adminNote userId',
    )
    .sort({ createdAt: -1 })
    .lean();

  return success(res, 200, 'Invitations fetched successfully.', { data: invites });
});

/**
 * Revoke an invitation.
 *
 * @route DELETE /api/events/:id/invites/:inviteId
 * @access Host / Admin
 */
exports.revokeEventInvite = asyncErrorHandler(async (req, res) => {
  const { id: eventId, inviteId } = req.params;
  const userId = req.user.user_id;

  const event = await Event.findById(eventId).select('hostId').lean();
  if (!event) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(userId) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Only the event host or admin can revoke invitations.');
  }

  const invite = await EventInvite.findOne({ _id: inviteId, eventId });
  if (!invite) return sendError(res, 404, 'Invitation not found.');

  invite.status = 'revoked';
  await invite.save();

  return success(res, 200, 'Invitation revoked successfully.');
});

/**
 * Public user requests an invite for an invite-only event.
 *
 * @route POST /api/events/:id/request-invite
 * @access Public (Auth Required)
 */
exports.requestEventInvite = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { userNote = '' } = req.body;
  const userId = req.user.user_id;

  const event = await Event.findById(eventId);
  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');
  if (event.visibility !== 'invite_only') {
    return sendError(res, 400, 'This event is not invite-only.');
  }

  const user = await User.findById(userId);
  if (!user) return sendError(res, 404, 'User not found.');
  const email = user.email;

  const existing = await EventInvite.findOne({ eventId, email });
  if (existing) {
    if (existing.status === 'requested') {
      return sendError(res, 400, 'You have already requested an invite.');
    }
    return sendError(res, 400, `You already have an invite with status: ${existing.status}.`);
  }

  const expiresAt = event.endDateTime || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const invite = await EventInvite.create({
    eventId,
    email,
    userId,
    status: 'requested',
    userNote,
    token: crypto.randomBytes(32).toString('hex'), // generated but unused until pending
    expiresAt,
  });

  // Notifications
  await sendEventInviteRequestConfirmation(eventId, user);
  await sendEventInviteRequestNotifyHost(eventId, invite, user);

  return success(res, 200, 'Invite request submitted successfully.', { data: invite });
});

/**
 * Reject an invite request.
 *
 * @route PUT /api/events/:id/invites/:inviteId/reject
 * @access Host / Admin
 */
exports.rejectEventInviteRequest = asyncErrorHandler(async (req, res) => {
  const { id: eventId, inviteId } = req.params;
  const { adminNote = '' } = req.body;
  const userId = req.user.user_id;

  const event = await Event.findById(eventId).select('hostId').lean();
  if (!event) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(userId) && req.user.role !== 'admin') {
    return sendError(res, 403, 'Only the event host or admin can reject requests.');
  }

  const invite = await EventInvite.findOne({ _id: inviteId, eventId });
  if (!invite) return sendError(res, 404, 'Invite request not found.');
  if (invite.status !== 'requested')
    return sendError(res, 400, 'Can only reject requested invites.');

  invite.status = 'rejected';
  invite.adminNote = adminNote;
  await invite.save();

  await sendEventInviteRequestRejected(eventId, invite);

  return success(res, 200, 'Invite request rejected successfully.');
});

// ═══════════════════════════════════════════════════════════════
//   QR SCAN / CHECK-IN
// ═══════════════════════════════════════════════════════════════

/**
 * Scan an attendee's QR code at the venue to verify and check them in.
 *
 * @route POST /api/events/:id/scan
 * @body  { registrationId: string }
 * @access Host / Admin / Entity Manager
 */
exports.scanAttendeePass = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { registrationId } = req.body;

  if (!registrationId) return sendError(res, 400, 'Registration ID is required.');

  const registration = await EventRegistration.findById(registrationId)
    .populate('userId', 'name email profile_img contact_no')
    .lean();

  if (!registration) return sendError(res, 404, 'Registration not found.');

  if (String(registration.eventId) !== String(eventId)) {
    return sendError(res, 400, 'Registration does not belong to this event.');
  }

  if (registration.joinedStatus !== 'Confirmed') {
    return sendError(res, 400, 'Registration is not confirmed.');
  }

  if (registration.checkedIn) {
    return success(res, 200, 'Attendee has already checked in.', {
      data: {
        alreadyCheckedIn: true,
        checkedInAt: registration.checkedInAt,
        attendee: registration.userId,
        bookedSeats: registration.bookedSeats,
      },
    });
  }

  await EventRegistration.findByIdAndUpdate(registrationId, {
    checkedIn: true,
    checkedInAt: new Date(),
  });

  return success(res, 200, 'Attendee checked in successfully.', {
    data: {
      alreadyCheckedIn: false,
      checkedInAt: new Date(),
      attendee: registration.userId,
      bookedSeats: registration.bookedSeats,
      paymentStatus: registration.paymentStatus,
      totalAmount: registration.totalAmount,
    },
  });
});
