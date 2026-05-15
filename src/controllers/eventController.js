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
const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const Entity = require('../models/entity');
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
const {
  formatEventForClient,
  isEventPast,
} = require('../utils/eventUtils');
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
} = require('../helper/eventEmailHelper');
const User = require('../models/user');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error: sendError } = require('../utils/responseHandler');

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

  const { venueId, venueName, location, internalNotes, adminNotes, venueNotes, pricingType, price, rules, category, description, tagline, title, groupingOffers, questionnaire, coupons, highlights, visibility } = req.body || {};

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

  const populated = await Event.findById(newEvent._id).populateForType('admin');

  void sendEventCreatedToHost(newEvent._id);
  invalidateEventCache();
  return success(res, 201, 'Event created and pending approval', formatEventForClient(populated));
});

// Get all events with filters
exports.getEvents = asyncErrorHandler(async (req, res) => {
  const { venueId, category, hostId, page = 1, limit = 20 } = req.query;

  const cacheKey = `events_${venueId || 'all'}_${category || 'all'}_${hostId || 'all'}_${page}_${limit}`;

  const responseData = await getOrSetCache(eventCache, cacheKey, 60, async () => {
    let query = {
      isDeleted: false,
      visibility: 'public',
      status: 'Approved',
    };

    if (venueId) query.venueId = venueId;
    if (category) query.category = { $in: [category] };
    if (hostId) query.hostId = hostId;

    const parsedPage = Number(page) || 1;
    const parsedLimit = Number(limit) || 20;
    const skip = (parsedPage - 1) * parsedLimit;

    const eventsQuery = Event.find(query).populateForType('public').sort({ startDateTime: 1 });

    const [events, total] = await Promise.all([
      parsedLimit > 0 ? eventsQuery.skip(skip).limit(parsedLimit) : [],
      Event.countDocuments(query),
    ]);

    return {
      data: events.map(formatEventForClient),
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
      visibility: 'public',
      status: 'Approved',
    }).populateForType('public');
    return evt || null; // cache null to prevent repeated misses for non-existent IDs
  });

  if (publicEvent) {
    await syncEventRemainingSeats(publicEvent);
    return success(res, 200, 'Event fetched successfully', formatEventForClient(publicEvent));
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

  return success(res, 200, 'Event fetched successfully', formatEventForClient(managedEvent));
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
  const updateData = normalizeEventPayload(req.body || {});

  const event = await Event.findById(id);
  if (!event || event.isDeleted) {
    return sendError(res, 404, 'Event not found');
  }

  const userId = req.user?.user_id?.toString();
  const isAdmin = req.user?.role === 'admin';
  const isHost = event.hostId?.toString() === userId;
  const userEntityId = req.user?.entity_id?.toString();
  const isVenueManager = req.user?.role === 'entity_manager' && userEntityId && event.venueId?.toString() === userEntityId;

  if (!isAdmin && !isHost && !isVenueManager) {
    return sendError(res, 403, 'Not authorized to update this event');
  }

  if (isHost) {
    if (!['Pending Approval', 'Rejected'].includes(event.status)) {
      return sendError(res, 403, `Event cannot be edited while status is ${event.status}`);
    }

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
      status: 'Pending Approval',
      venueApprovalStatus: 'Pending',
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
      const registrationsCount = await EventRegistration.countDocuments({ eventId: id });
      if (registrationsCount > 0) {
        return sendError(res, 403, 'Capacity cannot be changed after registrations have been made');
      }
      nextEventPatch.capacity = hostCapacity;
      nextEventPatch.remainingSeats = hostCapacity;
    }

    // Admin can update any field (including moderation state/internal notes) via this route.
    // For approve/reject flows, prefer the dedicated `/api/admin/events/:id/approve|reject` endpoints.

    const updatedEvent = await Event.findByIdAndUpdate(
      id,
      { $set: nextEventPatch },
      { new: true, runValidators: true }
    ).populateForType('admin');

    invalidateEventCache();
    return success(res, 200, 'Event updated and resubmitted for approval', formatEventForClient(updatedEvent));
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
      { new: true, runValidators: true }
    ).populateForType('admin');

    invalidateEventCache();
    return success(res, 200, 'Event updated for venue review', formatEventForClient(updatedEvent));
  }

  // Admin updates usually happen via adminEventController.js, but handled here just in case.
  const updatedEvent = await Event.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: true }
  ).populateForType('admin');

  invalidateEventCache();
  return success(res, 200, 'Event updated successfully', formatEventForClient(updatedEvent));
});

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
    const { bookedSeats = 1, paymentMethod = '', couponCode = '' } = req.body;
    const userId = req.user.user_id;

    const result = await session.withTransaction(async (session) => {
      const event = await Event.findById(eventId).session(session);
      const joinUser = await resolveEventJoinUser({
        requestUser: req.user,
        userId,
        session,
      });

      // Enforce profile completion for professionals
      if (!isProfessionalProfileComplete(joinUser)) {
        throw new Error('Please complete your profile before joining an event.');
      }

      if (!event || event.isDeleted) {
        throw new Error('Event not found');
      }

      ensureEventJoinEligibility({
        event,
        user: joinUser,
        userId,
      });

      const pricing = calculateEventPrice(event, bookedSeats, { couponCode });
      const { amount, bookedSeats: normalizedBookedSeats } = pricing;

      if (event.status !== 'Approved' || event.visibility !== 'public') {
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
        couponCode: pricing.couponCode,
        couponDiscount: pricing.couponDiscount,
        groupOfferPeople: pricing.groupOfferPeople,
        paymentMethod,
        paymentStatus,
        paidAmount: paymentStatus === 'Paid' || paymentStatus === 'Free' ? amount : 0,
        joinedStatus: 'Confirmed',
      });

      await registration.save({ session });

      await reserveEventSeats(event, normalizedBookedSeats, session);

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

    const populatedReg = await EventRegistration.findById(result.registration._id).populate('event');

    logger.info(`[EVENT_REGISTER] User: ${userId} | Event: ${eventId} | SeatsBooked: ${result.normalizedBookedSeats}`);

    const responseResult = {
      success: true,
      message: 'Registered successfully',
      sendJoinEmail: true,
      data: { registration: populatedReg },
    };

    res.status(201).json(responseResult);
    maybeNotifyEventJoin(responseResult, req.user?.user_id);
  } catch (error) {
    const message = String(error?.message || '').toLowerCase();
    if (message.includes('only working professionals') || message.includes('cannot join your own event')) {
      return sendError(res, 403, error.message);
    }
    if (error?.code === 11000 || message.includes('duplicate') || message.includes('seats') || message.includes('not open') || message.includes('already')) {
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

  const hostedEvents = await Event.find({ hostId: userId, isDeleted: false })
    .populateForType('admin')
    .sort({ startDateTime: 1 });

  await Promise.all(hostedEvents.map((event) => syncEventRemainingSeats(event)));

  const registrations = await EventRegistration.find({ userId })
    .populate({
      path: 'event',
      match: { isDeleted: false },
      populate: [
        {
          path: 'venue',
          select: 'name address location images keyHighlights status activity_status audit_status',
          populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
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
    hosted: hostedEvents.map(formatEventForClient),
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
      ? sections.map((s) => String(s || '').trim()).filter(Boolean).join(', ')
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
      createAndQueueNotification(admin._id, NOTIFICATION_TYPES.GENERAL, 'general_notification', { message: msg }, 'Event change request', msg, { eventId: event._id.toString() }),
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

  const query = { venueId: userEntityId, isDeleted: false, status: { $in: ['Pending Approval', 'Approved'] }, venueApprovalStatus: { $ne: 'Rejected' } };

  const [events, total] = await Promise.all([
    Event.find(query).populateForType('admin').sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
    Event.countDocuments(query),
  ]);

  return success(res, 200, 'Venue pending events fetched', { data: events.map(formatEventForClient), count: events.length, pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) } });
});

exports.approveVenueEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { venueNotes, visibility } = req.body || {};
  const { role: userRole, entity_id: userEntityId } = req.user;

  if (userRole !== 'entity_manager') return sendError(res, 403, 'Unauthorized');

  const event = await Event.findOne({ _id: eventId, isDeleted: false });
  if (!event || String(event.venueId) !== String(userEntityId)) return sendError(res, 404, 'Event not found');

  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be approved');
  if (event.status !== 'Pending Approval') return sendError(res, 400, 'Event not pending');

  event.venueApprovalStatus = 'Approved';
  event.visibility = visibility || event.visibility || 'public';
  if (venueNotes) event.venueNotes = venueNotes;

  await event.save();

  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, { decision: 'approved', source: 'venue', pendingAdminReview: true, notes: venueNotes || '' });

  invalidateEventCache();
  return success(res, 200, 'Venue approved event', formatEventForClient(updated));
});

exports.rejectVenueEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { venueNotes } = req.body || {};
  const { role: userRole, entity_id: userEntityId } = req.user;

  if (userRole !== 'entity_manager') return sendError(res, 403, 'Unauthorized');

  const event = await Event.findOne({ _id: eventId, isDeleted: false });
  if (!event || String(event.venueId) !== String(userEntityId)) return sendError(res, 404, 'Event not found');

  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be rejected');
  if (event.status !== 'Pending Approval') return sendError(res, 400, 'Event not pending');

  event.venueApprovalStatus = 'Rejected';
  event.status = 'Rejected';
  event.visibility = 'private';
  if (venueNotes) event.venueNotes = venueNotes;

  await event.save();

  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, { decision: 'rejected', source: 'venue', notes: venueNotes || '' });

  invalidateEventCache();
  return success(res, 200, 'Event rejected', formatEventForClient(updated));
});

exports.calculateEventPrice = asyncErrorHandler(async (req, res) => {
  const { eventId, bookedSeats = 1, couponCode = '' } = req.body;
  const userId = req.user?.user_id;
  const event = await Event.findById(eventId);
  const joinUser = await resolveEventJoinUser({ requestUser: req.user, userId });

  if (!event || event.isDeleted) return sendError(res, 404, 'Event not found');

  try {
    ensureEventJoinEligibility({ event, user: joinUser, userId });
  } catch (error) {
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('only working professionals') || msg.includes('cannot join your own event')) return sendError(res, 403, error.message);
    return sendError(res, 400, error.message);
  }

  if (event.status !== 'Approved') return sendError(res, 400, 'Event not available');

  const pricing = calculateEventPrice(event, bookedSeats, { couponCode });
  return success(res, 200, 'Pricing calculated successfully', pricing);
});

exports.createEventPaymentOrder = asyncErrorHandler(async (req, res) => {
  const { currency = 'INR', eventId, bookedSeats = 1, couponCode = '' } = req.body;
  const userId = req.user?.user_id;
  const joinUser = await resolveEventJoinUser({ requestUser: req.user, userId });

  if (String(joinUser?.role || '').toLowerCase() !== 'professional') return sendError(res, 403, 'Only professionals can join');

  const event = await Event.findById(eventId);
  if (!event) return sendError(res, 404, 'Event not found');

  try {
    ensureEventJoinEligibility({ event, user: joinUser, userId });
  } catch (error) {
    return sendError(res, 400, error.message);
  }
  
  if (event.status !== 'Approved') return sendError(res, 400, 'Event not available');

  const pricing = calculateEventPrice(event, bookedSeats, { couponCode });
  const { amount, bookedSeats: normalizedBookedSeats } = pricing;

  const usedSeats = await getConfirmedBookedSeats(eventId);
  if (Math.max(Number(event.capacity || 0) - usedSeats, 0) < normalizedBookedSeats) return sendError(res, 400, 'Not enough seats');

  let order;
  let status = 'pending';

  if (amount > 0) {
    order = await razorpayService.createRazorpayOrder(amount, currency);
  } else {
    order = { id: `order_free_${Date.now()}`, amount: 0, currency, status: 'captured' };
    status = 'completed';
  }

  const transaction = new PaymentTransaction({ user: userId, amount, currency, orderId: order.id, status, type: 'event_registration', metadata: { eventId, bookedSeats: normalizedBookedSeats, seatPrice: pricing.seatPrice, subtotal: pricing.subtotal, couponCode: pricing.couponCode, couponDiscount: pricing.couponDiscount, groupOfferPeople: pricing.groupOfferPeople } });
  await transaction.save();

  res.status(200).json({ success: true, order, transactionId: transaction._id, finalAmount: amount });
});

exports.verifyEventPaymentAndRegister = asyncErrorHandler(async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async (session) => {
      const userId = req.user?.user_id;
      if (!userId) {
        throw new Error('User not authenticated');
      }
      const joinUser = await resolveEventJoinUser({
        requestUser: req.user,
        userId,
        session,
      });

      // Validate payment signature
      if (orderId && paymentId && signature) {
        const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
        if (!isValid) {
          throw new Error('Invalid payment signature');
        }
      }

      // Fetch and validate transaction
      const transaction = await PaymentTransaction.findById(transactionId).session(session);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      if (String(transaction.user) !== String(userId)) {
        throw new Error('Transaction does not belong to the current user');
      }
      if (orderId && transaction.orderId && String(transaction.orderId) !== String(orderId)) {
        throw new Error('Order does not match transaction');
      }

      const eventId = transaction.metadata?.eventId;
      const bookedSeats = Number(transaction.metadata?.bookedSeats || 1);

      if (!eventId) {
        throw new Error('Transaction metadata missing eventId');
      }
      if (!Number.isFinite(bookedSeats) || bookedSeats < 1) {
        throw new Error('Invalid bookedSeats in transaction metadata');
      }

      if (transaction.status === 'completed') {
        const existing = await EventRegistration.findOne({ eventId: transaction.metadata.eventId, userId }).session(session);
        if (existing) return { success: true, message: 'Already registered', sendJoinEmail: false, data: { registration: existing } };
      }

      // Verify payment with Razorpay
      let payment = null;
      if (paymentId) {
        try {
          payment = await razorpayService.fetchPayment(paymentId);
          if (payment.status !== 'captured') {
            throw new Error('Payment failed - status not captured');
          }
          if (Number(payment.amount || 0) !== Math.round(Number(transaction.amount || 0) * 100)) {
            throw new Error('Payment amount mismatch');
          }
        } catch (err) {
          logger.error('Error fetching Razorpay payment:', err);
          throw new Error('Could not verify payment status with payment gateway');
        }
      }

      // Update transaction status
      transaction.status = 'completed';
      transaction.paymentId = paymentId;
      transaction.completedAt = new Date();
      await transaction.save({ session });

      // Get event details
      const event = await Event.findById(eventId).session(session);
      if (!event) {
        throw new Error('Event not found');
      }
      ensureEventJoinEligibility({
        event,
        user: joinUser,
        userId,
      });
      assertEventPricingIntegrity(event, transaction, bookedSeats);
      // Final sync will happen after registration is saved
      const { remainingSeats: currentRemaining } = await syncEventRemainingSeats(event, session);
      if (currentRemaining < bookedSeats) {
        throw new Error('Not enough seats available');
      }

      // Create event registration
      const registration = new EventRegistration({
        eventId: event._id,
        userId,
        bookedSeats,
        totalAmount: transaction.amount,
        seatPrice: Number(transaction.metadata?.seatPrice || 0),
        subtotal: Number(transaction.metadata?.subtotal || 0),
        couponCode: transaction.metadata?.couponCode || '',
        couponDiscount: Number(transaction.metadata?.couponDiscount || 0),
        groupOfferPeople: transaction.metadata?.groupOfferPeople || null,
        paymentStatus: 'Paid',
        paymentMethod: 'online',
        orderId,
        paymentId,
        razorpaySignature: signature,
        rawRazorpayDetails: payment || undefined,
        paidAmount: Number(transaction.amount || 0),
        joinedStatus: 'Confirmed',
      });

      await registration.save({ session });

      return { success: true, message: 'Event registration completed successfully', sendJoinEmail: true, data: { registration, transaction } };
    });

    res.status(200).json(result);
    maybeNotifyEventJoin(result, req.user?.user_id);
  } catch (error) {
    return sendError(res, 400, error.message);
  } finally {
    await session.endSession();
  }
});

exports.addEventHighlights = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { highlights } = req.body;
  if (!Array.isArray(highlights)) return sendError(res, 400, 'Highlights must be an array');

  const event = await Event.findOne({ _id: id, isDeleted: false });
  if (!event) return sendError(res, 404, 'Event not found');

  if (String(event.hostId) !== String(req.user.user_id) && req.user.role !== 'admin') return sendError(res, 403, 'Unauthorized');

  if (!isEventPast(event)) return sendError(res, 400, 'Event not finished');

  event.highlights = [...new Set([...(event.highlights || []), ...highlights])];
  await event.save();

  return success(res, 200, 'Highlights added successfully', { highlights: event.highlights });
});
