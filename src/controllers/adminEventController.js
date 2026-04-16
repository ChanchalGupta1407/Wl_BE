const Event = require('../models/event');
const User = require('../models/user');
const { buildEventDateFields, formatEventForClient, isEventPast } = require('../utils/eventUtils');
const { syncEventRemainingSeats } = require('../utils/eventSeatUtils');
const {
  sendEventCreatedToHost,
  sendEventCreatedToEntity,
  sendNewEventBroadcastAlert,
  sendEventModerationToHost,
  sendEventUpdatedNotifications,
} = require('../helper/eventEmailHelper');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');

const populateAttendees = {
  path: 'attendees',
  populate: { path: 'user', select: 'name email profile_img' },
};

const ensureEventExists = async (eventId) => {
  const event = await Event.findById(eventId);
  if (!event) return null;
  return event;
};

const populateEvent = (query) =>
  query
    .populate({
      path: 'venue',
      select: 'name address location images keyHighlights',
      populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
    })
    .populate('host', 'name email profile_img role')
    .populate(populateAttendees);

const getStringOrDefault = (value, defaultValue = '') =>
  typeof value === 'string' ? value : defaultValue;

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

const resolveEventVenueLink = async ({ venueId, venueName, location } = {}) => {
  const Entity = require('../models/entity');
  const mongoose = require('mongoose');
  const hasManualVenueDetails = Boolean(
    String(venueName || '').trim() ||
      String(location?.fullAddress || '').trim() ||
      String(location?.search || '').trim(),
  );

  if (venueId === null || !venueId) {
    return { normalizedVenueId: null, hasManualVenueDetails };
  }

  if (!mongoose.Types.ObjectId.isValid(venueId)) {
    if (hasManualVenueDetails) {
      return { normalizedVenueId: null, hasManualVenueDetails };
    }

    return { error: { status: 400, message: 'Invalid venue id' } };
  }

  const venue = await Entity.findById(venueId);
  if (!venue) {
    if (hasManualVenueDetails) {
      return { normalizedVenueId: null, hasManualVenueDetails };
    }

    return { error: { status: 404, message: 'Venue not found' } };
  }

  return { normalizedVenueId: venue._id, hasManualVenueDetails };
};

const validateEventVenuePayload = ({ normalizedVenueId, venueName, location } = {}) => {
  if (normalizedVenueId) {
    return null;
  }

  const trimmedVenueName = String(venueName || '').trim();
  const trimmedFullAddress = String(location?.fullAddress || '').trim();
  const trimmedCity = String(location?.city || '').trim();
  const trimmedState = String(location?.state || '').trim();
  const trimmedPostalCode = String(location?.postalCode || '').trim();

  if (!trimmedVenueName) return 'Venue name is required';
  if (trimmedVenueName.length > 200) return 'Venue name must be under 200 characters';

  if (!trimmedFullAddress) return 'Complete address is required';
  if (trimmedFullAddress.length > 500) return 'Complete address must be under 500 characters';

  if (!trimmedCity) return 'City is required';
  if (trimmedCity.length > 100) return 'City must be under 100 characters';

  if (!trimmedState) return 'State is required';
  if (trimmedState.length > 100) return 'State must be under 100 characters';

  if (!trimmedPostalCode) return 'Zip/Postal Code is required';

  // Only allow letters, numbers, spaces, and hyphens in postal code. Limit length 20.
  if (!/^[a-zA-Z0-9\s-]+$/.test(trimmedPostalCode) || trimmedPostalCode.length > 20) {
    return 'Please enter a valid Zip/Postal Code';
  }

  return null;
};

// POST /api/admin/events
exports.createAdminEvent = async (req, res, next) => {
  try {
    const {
      title,
      tagline,
      description,
      category,
      startDateTime,
      endDateTime,
      capacity,
      pricingType,
      price,
      rules,
      venueId,
      venueName,
      venueAddress,
      image,
      images,
      internalNotes,
      adminNotes,
      venueNotes,
      groupingOffers,
      questionnaire,
      coupons,
      location,
      visibility,
    } = req.body || {};

    const hostId = req.user?.user_id;
    const normalizedCapacity = Number(capacity);

    if (!Number.isFinite(normalizedCapacity) || normalizedCapacity < 1) {
      return res.status(400).json({ success: false, message: 'capacity must be a number >= 1' });
    }

    const venueResolution = await resolveEventVenueLink({ venueId, venueName, location });
    if (venueResolution.error) {
      return res
        .status(venueResolution.error.status)
        .json({ success: false, message: venueResolution.error.message });
    }
    const venueValidationError = validateEventVenuePayload({
      normalizedVenueId: venueResolution.normalizedVenueId,
      venueName,
      location,
    });
    if (venueValidationError) {
      return res.status(400).json({ success: false, message: venueValidationError });
    }

    const normalizedImages = Array.isArray(images) ? images.filter(Boolean) : image ? [image] : [];
    const primaryImage = normalizedImages[0] || image || null;
    const normalizedSchedule = buildEventDateFields({
      startDateTime,
      endDateTime,
    });
    const newEvent = new Event({
      title,
      tagline: tagline || '',
      description,
      category: Array.isArray(category) ? category : category ? [category] : [],
      startDateTime: normalizedSchedule.startDateTime,
      endDateTime: normalizedSchedule.endDateTime,
      capacity: normalizedCapacity,
      remainingSeats: normalizedCapacity,
      pricingType: pricingType || (Number(price) > 0 ? 'Paid' : 'Free'),
      price: Number(price) || 0,
      rules: rules || '',
      venueId: venueResolution.normalizedVenueId,
      venueName: getStringOrDefault(venueName),
      venueAddress: getStringOrDefault(venueAddress),
      hostId,
      createdBy: hostId,
      image: primaryImage,
      images: normalizedImages,
      status: 'Approved',
      venueApprovalStatus: 'Approved',
      internalNotes: getStringOrDefault(internalNotes),
      adminNotes: getStringOrDefault(adminNotes),
      venueNotes: getStringOrDefault(venueNotes),
      groupingOffers: Array.isArray(groupingOffers) ? groupingOffers : [],
      questionnaire: typeof questionnaire === 'string' ? questionnaire : '',
      coupons: Array.isArray(coupons) ? coupons : [],
      location: location || {
        search: '',
        fullAddress: '',
        city: '',
        state: '',
        postalCode: '',
      },
      visibility: visibility || 'public',
      source: 'admin',
    });

    await newEvent.save();

    const populated = await populateEvent(Event.findById(newEvent._id));

    void sendEventCreatedToHost(newEvent._id);
    void sendEventCreatedToEntity(newEvent._id);
    // void sendNewEventBroadcastAlert(newEvent._id);

    return res.status(201).json({
      success: true,
      message: 'Admin event created successfully',
      data: formatEventForClient(populated),
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/events
exports.getAdminEvents = async (req, res, next) => {
  try {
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
      const matchingRequesters = await User.find({
        role: requesterRole,
      }).select('_id');
      const requesterIds = matchingRequesters.map((user) => user._id);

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
      const dateQuery = [
        { endDateTime: { $gte: now } },
        { endDateTime: null },
        { endDateTime: { $exists: false } },
      ];
      query.$and = query.$and || [];
      query.$and.push({ $or: dateQuery });
    }

    const parsedPage = page ? Number(page) : 1;
    const parsedLimit = limit ? Number(limit) : 50;
    const skip = (parsedPage - 1) * parsedLimit;
    const eventsQuery = populateEvent(Event.find(query)).sort({ createdAt: -1 });

    const [events, total] = await Promise.all([
      parsedLimit > 0 ? eventsQuery.skip(skip).limit(parsedLimit) : [],
      Event.countDocuments(query),
    ]);

    await Promise.all(events.map((event) => syncEventRemainingSeats(event)));

    return res.status(200).json({
      success: true,
      data: events.map(formatEventForClient),
      count: events.length,
      pagination: {
        total,
        page: parsedPage,
        pages: parsedLimit > 0 ? Math.ceil(total / parsedLimit) : 1,
      },
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/admin/events/:id
exports.getAdminEventById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const event = await populateEvent(Event.findOne({ _id: id }));

    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    await syncEventRemainingSeats(event);

    return res.status(200).json({ success: true, data: formatEventForClient(event) });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/events/:id/approve
exports.approveEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { adminNotes, internalNotes, visibility } = req.body || {};

    const event = await ensureEventExists(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    if (isEventPast(event)) {
      return res.status(400).json({ success: false, message: 'Past events cannot be approved' });
    }

    event.status = 'Approved';
    event.visibility = visibility || 'public';
    const nextAdminNotes = getOptionalString(adminNotes);
    const nextInternalNotes = getOptionalString(internalNotes);
    if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
    if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;

    await event.save();

    const updated = await populateEvent(Event.findById(eventId));

    void sendEventModerationToHost(eventId, {
      decision: 'approved',
      source: 'admin',
      notes: nextAdminNotes || '',
    });
    // void sendNewEventBroadcastAlert(eventId);

    return res
      .status(200)
      .json({ success: true, message: 'Event approved', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/events/:id/reject
exports.rejectEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { adminNotes, internalNotes, visibility } = req.body || {};

    const event = await ensureEventExists(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    if (isEventPast(event)) {
      return res.status(400).json({ success: false, message: 'Past events cannot be rejected' });
    }

    event.status = 'Rejected';
    // Keep rejected events non-public.
    event.visibility = visibility || 'private';
    const nextAdminNotes = getOptionalString(adminNotes);
    const nextInternalNotes = getOptionalString(internalNotes);
    if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
    if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;

    await event.save();

    const updated = await populateEvent(Event.findById(eventId));

    void sendEventModerationToHost(eventId, {
      decision: 'rejected',
      source: 'admin',
      notes: nextAdminNotes || '',
    });

    return res
      .status(200)
      .json({ success: true, message: 'Event rejected', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/events/:id/cancel
exports.cancelEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { adminNotes, internalNotes } = req.body || {};

    const event = await ensureEventExists(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    event.status = 'Cancelled';
    const nextAdminNotes = getOptionalString(adminNotes);
    const nextInternalNotes = getOptionalString(internalNotes);
    if (nextAdminNotes !== null) event.adminNotes = nextAdminNotes;
    if (nextInternalNotes !== null) event.internalNotes = nextInternalNotes;
    event.visibility = 'private';

    await event.save();

    const updated = await populateEvent(Event.findById(eventId));

    return res
      .status(200)
      .json({ success: true, message: 'Event cancelled', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/admin/events/:id
exports.deleteEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;

    const updated = await populateEvent(
      Event.findOneAndUpdate(
        { _id: eventId },
        { $set: { isDeleted: true, status: 'Cancelled', visibility: 'private' } },
        { new: true, runValidators: true },
      ),
    );

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    return res
      .status(200)
      .json({ success: true, message: 'Event deleted', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

// PUT /api/admin/events/:id
exports.adminUpdateEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const updateData = { ...(req.body || {}) };
    const existingEvent = await ensureEventExists(eventId);

    if (!existingEvent) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    if (isEventPast(existingEvent)) {
      return res.status(400).json({ success: false, message: 'Past events cannot be edited' });
    }

    const normalizedStatus = String(existingEvent.status || '')
      .trim()
      .toLowerCase();
    if (!['pending approval', 'pending', 'approved'].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Only pending or approved upcoming events can be edited',
      });
    }

    const wasApproved =
      String(existingEvent.status || '')
        .trim()
        .toLowerCase() === 'approved';

    for (const protectedField of ADMIN_EVENT_PROTECTED_FIELDS) {
      delete updateData[protectedField];
    }

    if ('images' in updateData || 'image' in updateData) {
      const normalizedImages = Array.isArray(updateData.images)
        ? updateData.images.filter(Boolean)
        : updateData.image
          ? [updateData.image]
          : [];

      updateData.images = normalizedImages;
      updateData.image = normalizedImages[0] || updateData.image || null;
    }

    if (
      'startDateTime' in updateData ||
      'endDateTime' in updateData ||
      'date' in updateData ||
      'startTime' in updateData ||
      'endTime' in updateData
    ) {
      const normalizedSchedule = buildEventDateFields({
        startDateTime: updateData.startDateTime,
        endDateTime: updateData.endDateTime,
        date: updateData.date,
        startTime: updateData.startTime,
        endTime: updateData.endTime,
      });

      updateData.startDateTime = normalizedSchedule.startDateTime;
      updateData.endDateTime = normalizedSchedule.endDateTime;
    }

    delete updateData.date;
    delete updateData.startTime;
    delete updateData.endTime;

    if (Object.prototype.hasOwnProperty.call(updateData, 'venueId')) {
      const venueResolution = await resolveEventVenueLink({
        venueId: updateData.venueId,
        venueName: updateData.venueName,
        location: updateData.location,
      });

      if (venueResolution.error) {
        return res
          .status(venueResolution.error.status)
          .json({ success: false, message: venueResolution.error.message });
      }

      updateData.venueId = venueResolution.normalizedVenueId;

      const venueValidationError = validateEventVenuePayload({
        normalizedVenueId: venueResolution.normalizedVenueId,
        venueName: updateData.venueName ?? existingEvent.venueName,
        location: updateData.location ?? existingEvent.location,
      });
      if (venueValidationError) {
        return res.status(400).json({ success: false, message: venueValidationError });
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

    const updated = await populateEvent(
      Event.findOneAndUpdate(
        { _id: eventId },
        { $set: updateData },
        { new: true, runValidators: true },
      ),
    );

    if (wasApproved) {
      const coreFieldsChanged =
        existingEvent.title !== updated.title ||
        existingEvent.startDateTime?.getTime() !== updated.startDateTime?.getTime() ||
        existingEvent.endDateTime?.getTime() !== updated.endDateTime?.getTime() ||
        String(existingEvent.venueId || '') !== String(updated.venueId || '') ||
        existingEvent.venueName !== updated.venueName ||
        existingEvent.location?.fullAddress !== updated.location?.fullAddress;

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
            { eventId: updated._id.toString() },
            null,
            'Event updated',
            'general_notification',
            { message: adminMessage },
          );
        }

        void sendEventUpdatedNotifications(eventId);
      }
    }

    return res
      .status(200)
      .json({ success: true, message: 'Event updated', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};
