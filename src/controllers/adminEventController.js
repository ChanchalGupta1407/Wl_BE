/**
 * @module AdminEventController
 * @description
 * Handles administrative actions for events, allowing admins to bypass normal
 * host-level restrictions (such as editing approved/past events or changing capacities post-registration).
 *
 * ARCHITECTURAL DESIGN:
 * 1. Controller Standardization: Mirrors the structure of `eventController.js` but skips role checks.
 * 2. Shared Workflows: Actively uses `normalizeEventPayload` and `resolveEventVenueLink` to ensure
 *    that admin edits do not accidentally bypass core data integrity rules (like valid capacities or ZIP codes).
 * 3. Unified Error Handling: Wrapped with `asyncErrorHandler` and standardized response formatters.
 */
const Event = require('../models/event');
const User = require('../models/user');
const { formatEventForClient, isEventPast } = require('../utils/eventUtils');
const { syncEventRemainingSeats, getConfirmedBookedSeats } = require('../utils/eventSeatUtils');
const {
  formatRange,
  sendEventCreatedToHost,
  sendEventCreatedToEntity,
  sendEventModerationToHost,
  sendEventUpdatedNotifications,
} = require('../helper/eventEmailHelper');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const {
  resolveEventVenueLink,
  validateEventVenuePayload,
  normalizeEventPayload,
} = require('../utils/eventWorkflowUtils');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error: sendError } = require('../utils/responseHandler');
const { invalidateEventCache } = require('../utils/cache');
const {
  validateEventCouponsPayload,
  syncEventPromoCodes,
  attachPromoCodesToEvents,
} = require('../utils/promoCodeUtils');

const getOptionalString = (value) => (typeof value === 'string' ? value : null);
const ADMIN_EVENT_PROTECTED_FIELDS = new Set([
  '_id',
  'remainingSeats',
  'createdBy',
  'hostId',
  'source',
  'attendees',
  'createdAt',
  'updatedAt',
  '__v',
]);

const ensureEventExists = async (eventId) => {
  const event = await Event.findById(eventId);
  return event || null;
};

/**
 * Creates a new event forcefully as an admin.
 *
 * @route POST /api/admin/events
 * @description
 * Inherently trusts the admin and sets the event directly to "Approved" with visibility "public".
 * Uses `normalizeEventPayload` to cleanly process arrays and date fields before saving.
 */
// POST /api/admin/events
exports.createAdminEvent = asyncErrorHandler(async (req, res) => {
  const hostId = req.user?.user_id;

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
    groupingOffers,
    questionnaire,
    coupons,
    visibility,
  } = req.body || {};

  const normalizedData = normalizeEventPayload(req.body || {});

  const venueResolution = await resolveEventVenueLink({ venueId, venueName, location });
  if (venueResolution.error) {
    return sendError(res, venueResolution.error.status, venueResolution.error.message);
  }
  const venueValidationError = validateEventVenuePayload({
    normalizedVenueId: venueResolution.normalizedVenueId,
    venueName,
    location,
  });
  if (venueValidationError) {
    return sendError(res, 400, venueValidationError);
  }

  const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Prevent rapid duplicate submissions within 15 seconds
  if (req.body?.title) {
    const recentDuplicate = await Event.findOne({
      hostId,
      title: { $regex: new RegExp(`^${escapeRegex(String(req.body.title).trim())}$`, 'i') },
      createdAt: { $gte: new Date(Date.now() - 15000) },
    });
    if (recentDuplicate) {
      const populated = await Event.findById(recentDuplicate._id).populateForType('admin');
      return success(res, 201, 'Admin event created successfully', formatEventForClient(populated));
    }
  }

  const newEvent = new Event({
    ...normalizedData,
    venueId: venueResolution.normalizedVenueId,
    venueName: typeof venueName === 'string' ? venueName : '',
    venueAddress: typeof req.body.venueAddress === 'string' ? req.body.venueAddress : '',
    hostId,
    createdBy: hostId,
    remainingSeats: req.body?.remainingSeats !== undefined ? Number(req.body.remainingSeats) : normalizedData.capacity,
    status: 'Approved',
    venueApprovalStatus: 'Approved',
    internalNotes: typeof internalNotes === 'string' ? internalNotes : '',
    adminNotes: typeof adminNotes === 'string' ? adminNotes : '',
    venueNotes: typeof venueNotes === 'string' ? venueNotes : '',
    groupingOffers: Array.isArray(groupingOffers) ? groupingOffers : [],
    questionnaire: typeof questionnaire === 'string' ? questionnaire : '',
    coupons: Array.isArray(coupons) ? coupons : [],
    location: location || { search: '', fullAddress: '', city: '', state: '', postalCode: '' },
    visibility: visibility || 'public',
    source: 'admin',
  });

  await newEvent.save();

  if (Array.isArray(req.body?.coupons)) {
    await syncEventPromoCodes(newEvent._id, req.body.coupons);
  }

  const populated = await Event.findById(newEvent._id).populateForType('admin');

  void sendEventCreatedToHost(newEvent._id);
  void sendEventCreatedToEntity(newEvent._id);

  const { scheduleEventLifecycleJobs } = require('../helper/eventAgendaHelper');
  void scheduleEventLifecycleJobs(newEvent);

  invalidateEventCache();
  return success(res, 201, 'Admin event created successfully', formatEventForClient(populated));
});

// GET /api/admin/events
exports.getAdminEvents = asyncErrorHandler(async (req, res) => {
  const {
    status,
    venueId,
    hostId,
    visibility,
    category,
    page,
    limit,
    dateFilter,
    search,
    changeRequestStatus,
    requesterRole,
  } = req.query;

  const query = {};
  if (status) query.status = status;
  if (venueId) query.venueId = venueId;
  if (hostId) query.hostId = hostId;
  if (visibility) query.visibility = visibility;
  if (category) query.category = { $in: [category] };
  if (changeRequestStatus) {
    query['changeRequest.status'] = changeRequestStatus;
  }
  if (requesterRole === 'professional' || requesterRole === 'entity_manager') {
    const matchingRequesters = await User.find({ role: requesterRole }).select('_id');
    const requesterIds = matchingRequesters.map((u) => u._id);

    query.$and = query.$and || [];
    query.$and.push({
      $or: [{ source: requesterRole }, { 'changeRequest.requestedBy': { $in: requesterIds } }],
    });
  }
  if (search && String(search).trim()) {
    const searchRegex = new RegExp(String(search).trim(), 'i');
    query.$or = [
      { title: searchRegex },
      { tagline: searchRegex },
      { description: searchRegex },
      { venueName: searchRegex },
      { hostName: searchRegex },
      { 'location.search': searchRegex },
      { 'location.city': searchRegex },
      { 'location.fullAddress': searchRegex },
    ];
  }

  const now = new Date();
  if (dateFilter === 'past') {
    query.endDateTime = { $lt: now };
  } else if (dateFilter === 'active') {
    query.$and = query.$and || [];
    query.$and.push({
      $or: [
        { endDateTime: { $gte: now } },
        { endDateTime: null },
        { endDateTime: { $exists: false } },
      ],
    });
  }

  const parsedPage = page ? Number(page) : 1;
  const parsedLimit = limit ? Number(limit) : 50;
  const skip = (parsedPage - 1) * parsedLimit;
  const eventsQuery = Event.find(query).populateForType('admin').sort({ createdAt: -1 });

  const [events, total] = await Promise.all([
    parsedLimit > 0 ? eventsQuery.skip(skip).limit(parsedLimit) : [],
    Event.countDocuments(query),
  ]);

  await Promise.all(events.map((event) => syncEventRemainingSeats(event)));

  const eventsWithPromos = await attachPromoCodesToEvents(events, { includeHiddenCoupons: true });

  return success(res, 200, 'Admin events fetched', {
    data: eventsWithPromos.map((e) => formatEventForClient(e, { includeHiddenCoupons: true })),
    count: events.length,
    pagination: {
      total,
      page: parsedPage,
      pages: parsedLimit > 0 ? Math.ceil(total / parsedLimit) : 1,
    },
  });
});

// GET /api/admin/events/:id
exports.getAdminEventById = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const event = await Event.findOne({ _id: id }).populateForType('admin');

  if (!event) {
    return sendError(res, 404, 'Event not found');
  }

  await syncEventRemainingSeats(event);

  const eventWithPromos = await attachPromoCodesToEvents(event, { includeHiddenCoupons: true });

  return success(
    res,
    200,
    'Event fetched successfully',
    formatEventForClient(eventWithPromos, { includeHiddenCoupons: true }),
  );
});

// PUT /api/admin/events/:id/approve
exports.approveEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { adminNotes, internalNotes, visibility } = req.body || {};

  const event = await ensureEventExists(eventId);
  if (!event) return sendError(res, 404, 'Event not found');
  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be approved');

  event.status = 'Approved';
  event.visibility = visibility || event.visibility || 'public';
  const nextAdminNotes = getOptionalString(adminNotes);
  const nextInternalNotes = getOptionalString(internalNotes);
  if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
  if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;

  await event.save();
  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, {
    decision: 'approved',
    source: 'admin',
    notes: nextAdminNotes || '',
  });

  const { scheduleEventLifecycleJobs } = require('../helper/eventAgendaHelper');
  void scheduleEventLifecycleJobs(updated);

  invalidateEventCache();
  return success(res, 200, 'Event approved', formatEventForClient(updated));
});

// PUT /api/admin/events/:id/reject
exports.rejectEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { adminNotes, internalNotes, visibility } = req.body || {};

  const event = await ensureEventExists(eventId);
  if (!event) return sendError(res, 404, 'Event not found');
  if (isEventPast(event)) return sendError(res, 400, 'Past events cannot be rejected');

  event.status = 'Rejected';
  event.visibility = visibility || 'private';
  const nextAdminNotes = getOptionalString(adminNotes);
  const nextInternalNotes = getOptionalString(internalNotes);
  if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
  if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;

  await event.save();
  const updated = await Event.findById(eventId).populateForType('admin');

  void sendEventModerationToHost(eventId, {
    decision: 'rejected',
    source: 'admin',
    notes: nextAdminNotes || '',
  });

  const { cancelEventLifecycleJobs } = require('../helper/eventAgendaHelper');
  void cancelEventLifecycleJobs(eventId);

  invalidateEventCache();
  return success(res, 200, 'Event rejected', formatEventForClient(updated));
});

// PUT /api/admin/events/:id/cancel
exports.cancelEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const { adminNotes, internalNotes } = req.body || {};

  const event = await ensureEventExists(eventId);
  if (!event) return sendError(res, 404, 'Event not found');

  event.status = 'Cancelled';
  const nextAdminNotes = getOptionalString(adminNotes);
  const nextInternalNotes = getOptionalString(internalNotes);
  if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
  if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;
  event.visibility = 'private';

  await event.save();
  const updated = await Event.findById(eventId).populateForType('admin');

  const { cancelEventLifecycleJobs } = require('../helper/eventAgendaHelper');
  void cancelEventLifecycleJobs(eventId);

  invalidateEventCache();
  return success(res, 200, 'Event cancelled', formatEventForClient(updated));
});

// DELETE /api/admin/events/:id
exports.deleteEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;
  const adminNote = req.body?.adminNote || req.query?.adminNote || '';

  const event = await Event.findById(eventId);
  if (!event) return sendError(res, 404, 'Event not found');

  const PromoCode = require('../models/promoCodes');
  const PaymentTransaction = require('../models/paymentTransaction');
  const EventRegistration = require('../models/eventRegistration');
  const EventInvite = require('../models/eventInvite');
  const EventMagicLink = require('../models/eventMagicLink');
  const WalletTransaction = require('../models/walletTransaction');
  const Notification = require('../models/notification');
  const { cancelEventLifecycleJobs } = require('../helper/eventAgendaHelper');
  const { sendEventDeletedByAdminToHost } = require('../helper/eventEmailHelper');

  // Fetch host user details before event is deleted (for notifying professional / entity_manager)
  let hostUser = null;
  if (event.hostId) {
    hostUser = await User.findById(event.hostId).select('name email role').lean();
  }

  // 1. Delete associated promocodes / coupons
  await PromoCode.deleteMany({ event_id: eventId });

  // 2. Delete payment transactions related to this event (platform fee & ticket payments)
  await PaymentTransaction.deleteMany({
    $or: [
      { 'metadata.eventId': eventId },
      { 'metadata.eventId': eventId.toString() },
      { eventId },
    ],
  });

  // 3. Delete event registrations / tickets
  await EventRegistration.deleteMany({ eventId });

  // 4. Delete event invites & magic links
  await EventInvite.deleteMany({ eventId });
  await EventMagicLink.deleteMany({ eventId });

  // 5. Delete wallet transactions linked to this event
  await WalletTransaction.deleteMany({ eventId });

  // 6. Delete notifications tied to this event
  await Notification.deleteMany({
    $or: [
      { 'data.eventId': eventId },
      { 'data.eventId': eventId.toString() },
    ],
  });

  // 7. Cancel scheduled agenda background reminder/broadcast jobs
  try {
    await cancelEventLifecycleJobs(eventId);
  } catch (err) {
    // Keep deletion resilient even if agenda manager is inactive
  }

  // 8. Delete the event itself permanently
  await Event.findByIdAndDelete(eventId);

  // 9. Send email notification to the creator (professional / entity_manager / host)
  if (hostUser?.email) {
    void sendEventDeletedByAdminToHost(event, hostUser, adminNote);
  }

  invalidateEventCache();
  return success(res, 200, 'Event and all associated data deleted successfully', { id: eventId });
});

/**
 * Updates any event forcefully as an admin.
 *
 * @route PUT /api/admin/events/:id
 * @description
 * Allows admins to override standard validations (e.g., changing capacity even if registrations exist).
 * The payload still runs through `normalizeEventPayload` to ensure DB schema integrity.
 */
// PUT /api/admin/events/:id
exports.adminUpdateEvent = asyncErrorHandler(async (req, res) => {
  const { id: eventId } = req.params;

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

  const existingEvent = await ensureEventExists(eventId);

  if (!existingEvent) return sendError(res, 404, 'Event not found');
  if (isEventPast(existingEvent)) return sendError(res, 400, 'Past events cannot be edited');

  const normalizedStatus = String(existingEvent.status || '')
    .trim()
    .toLowerCase();
  if (!['pending approval', 'pending', 'approved'].includes(normalizedStatus)) {
    return sendError(res, 400, 'Only pending or approved upcoming events can be edited');
  }

  const wasApproved = normalizedStatus === 'approved';

  const couponError = validateEventCouponsPayload(req.body?.coupons);
  if (couponError) {
    return sendError(res, 400, couponError);
  }

  const updateData = normalizeEventPayload(req.body || {});

  for (const protectedField of ADMIN_EVENT_PROTECTED_FIELDS) {
    delete updateData[protectedField];
  }

  if (updateData.capacity !== undefined && updateData.capacity !== existingEvent.capacity) {
    const bookedSeats = await getConfirmedBookedSeats(eventId);
    if (updateData.capacity < bookedSeats) {
      return sendError(res, 400, `Capacity cannot be reduced below the number of currently booked seats (${bookedSeats}).`);
    }
    updateData.remainingSeats = updateData.capacity - bookedSeats;
  }


  if (Object.prototype.hasOwnProperty.call(updateData, 'venueId')) {
    const venueResolution = await resolveEventVenueLink({
      venueId: updateData.venueId,
      venueName: updateData.venueName,
      location: updateData.location,
    });

    if (venueResolution.error) {
      return sendError(res, venueResolution.error.status, venueResolution.error.message);
    }

    updateData.venueId = venueResolution.normalizedVenueId;

    const venueValidationError = validateEventVenuePayload({
      normalizedVenueId: venueResolution.normalizedVenueId,
      venueName: updateData.venueName ?? existingEvent.venueName,
      location: updateData.location ?? existingEvent.location,
    });
    if (venueValidationError) {
      return sendError(res, 400, venueValidationError);
    }
  }

  if (wasApproved && existingEvent.changeRequest?.status === 'pending') {
    updateData.changeRequest = {
      status: 'completed',
      requestedBy: existingEvent.changeRequest?.requestedBy || null,
      requestedAt: existingEvent.changeRequest?.requestedAt || null,
      sections: existingEvent.changeRequest?.sections || '',
      details: existingEvent.changeRequest?.details || '',
      requestedFields: Array.isArray(existingEvent.changeRequest?.requestedFields)
        ? existingEvent.changeRequest.requestedFields
            .map((field) => ({
              key: field?.key || '',
              label: field?.label || '',
              value: field?.value || '',
            }))
            .filter((field) => field.key && field.label && String(field.value || '').trim())
        : [],
      images: Array.isArray(existingEvent.changeRequest?.images)
        ? existingEvent.changeRequest.images.filter(Boolean)
        : [],
      resolvedAt: new Date(),
    };
  }

  const updated = await Event.findOneAndUpdate(
    { _id: eventId },
    { $set: updateData },
    { new: true, runValidators: true },
  ).populateForType('admin');

  if (Array.isArray(req.body?.coupons)) {
    await syncEventPromoCodes(eventId, req.body.coupons);
  }

  if (wasApproved) {
    const changes = [];

    if (existingEvent.title !== updated.title) {
      changes.push({
        label: 'Event Title',
        oldValue: existingEvent.title || '—',
        newValue: updated.title || '—',
      });
    }

    if (
      existingEvent.startDateTime?.getTime() !== updated.startDateTime?.getTime() ||
      existingEvent.endDateTime?.getTime() !== updated.endDateTime?.getTime()
    ) {
      const { dateLine: oldDate, timeLine: oldTime } = formatRange(existingEvent.startDateTime, existingEvent.endDateTime);
      const { dateLine: newDate, timeLine: newTime } = formatRange(updated.startDateTime, updated.endDateTime);
      changes.push({
        label: 'Date & Time',
        oldValue: `${oldDate} (${oldTime})`,
        newValue: `${newDate} (${newTime})`,
      });
    }

    if (
      String(existingEvent.venueId || '') !== String(updated.venueId || '') ||
      existingEvent.venueName !== updated.venueName
    ) {
      changes.push({
        label: 'Venue',
        oldValue: existingEvent.venueName || '—',
        newValue: updated.venueName || '—',
      });
    }

    const oldAddr = existingEvent.location?.fullAddress || existingEvent.venueAddress;
    const newAddr = updated.location?.fullAddress || updated.venueAddress;
    if (oldAddr !== newAddr) {
      changes.push({
        label: 'Venue Address',
        oldValue: oldAddr || '—',
        newValue: newAddr || '—',
      });
    }

    if (existingEvent.pricingType !== updated.pricingType || Number(existingEvent.price) !== Number(updated.price)) {
      changes.push({
        label: 'Price',
        oldValue: existingEvent.pricingType === 'Free' ? 'Free' : `₹${existingEvent.price}`,
        newValue: updated.pricingType === 'Free' ? 'Free' : `₹${updated.price}`,
      });
    }

    if (existingEvent.capacity !== updated.capacity) {
      changes.push({
        label: 'Capacity',
        oldValue: `${existingEvent.capacity} seats`,
        newValue: `${updated.capacity} seats`,
      });
    }

    if (existingEvent.tagline !== updated.tagline && (existingEvent.tagline || updated.tagline)) {
      changes.push({
        label: 'Tagline',
        oldValue: existingEvent.tagline || '—',
        newValue: updated.tagline || '—',
      });
    }

    if (existingEvent.visibility !== updated.visibility) {
      changes.push({
        label: 'Visibility',
        oldValue: existingEvent.visibility || '—',
        newValue: updated.visibility || '—',
      });
    }

    const coreFieldsChanged = changes.length > 0;

    if (coreFieldsChanged) {
      const hostId = existingEvent.hostId;
      const adminMessage = `Your approved event "${updated.title}" has been updated by the admin.`;

      if (hostId) {
        await createAndQueueNotification(
          hostId,
          NOTIFICATION_TYPES.GENERAL,
          'general_notification',
          { message: adminMessage },
          'Event updated',
          adminMessage,
          { eventId: updated._id.toString(), url: `/events/${updated._id.toString()}` },
          null,
          'Event updated',
          'general_notification',
          { message: adminMessage },
        );
      }

      void sendEventUpdatedNotifications(eventId, { changes });
    }
    const { scheduleEventLifecycleJobs } = require('../helper/eventAgendaHelper');
    void scheduleEventLifecycleJobs(updated);
  }

  const updatedWithPromos = await attachPromoCodesToEvents(updated, { includeHiddenCoupons: true });

  invalidateEventCache();
  return success(
    res,
    200,
    'Event updated',
    formatEventForClient(updatedWithPromos, { includeHiddenCoupons: true }),
  );
});
