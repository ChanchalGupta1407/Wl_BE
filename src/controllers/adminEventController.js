const Event = require('../models/event');
const {
  buildEventDateFields,
  formatEventForClient,
  isEventPast,
} = require('../utils/eventUtils');
const { syncEventRemainingSeats } = require('../utils/eventSeatUtils');
const {
  sendEventCreatedToHost,
  sendEventCreatedToEntity,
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
  if (!event || event.isDeleted) return null;
  return event;
};

const populateEvent = (query) =>
  query
    .populate({
      path: 'venue',
      select: 'name address location images keyHighlights',
      populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
    })
    .populate('host', 'name email profile_img')
    .populate(populateAttendees);

const getStringOrDefault = (value, defaultValue = '') =>
  typeof value === 'string' ? value : defaultValue;

const getOptionalString = (value) => (typeof value === 'string' ? value : null);
const ADMIN_EVENT_PROTECTED_FIELDS = new Set([
  '_id',
  'remainingSeats',
  'createdBy',
  'hostId',
  'venueId',
  'attendees',
  'createdAt',
  'updatedAt',
  '__v',
]);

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
      venueId,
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
    });

    await newEvent.save();

    const populated = await populateEvent(Event.findById(newEvent._id));

    void sendEventCreatedToHost(newEvent._id);
    void sendEventCreatedToEntity(newEvent._id);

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
    const { status, venueId, hostId, visibility, category, page, limit, dateFilter } = req.query;

    const query = { isDeleted: false };
    if (status) query.status = status;
    if (venueId) query.venueId = venueId;
    if (hostId) query.hostId = hostId;
    if (visibility) query.visibility = visibility;
    if (category) query.category = { $in: [category] };

    const now = new Date();
    if (dateFilter === 'past') {
      query.endDateTime = { $lt: now };
    } else if (dateFilter === 'active') {
      query.$or = [
        { endDateTime: { $gte: now } },
        { endDateTime: null },
        { endDateTime: { $exists: false } },
      ];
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
    const event = await populateEvent(Event.findOne({ _id: id, isDeleted: false }));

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

    const updated = await populateEvent(Event.findOneAndUpdate(
      { _id: eventId, isDeleted: false },
      { $set: { isDeleted: true, status: 'Cancelled', visibility: 'private' } },
      { new: true, runValidators: true }
    ));

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    return res.status(200).json({ success: true, message: 'Event deleted', data: formatEventForClient(updated) });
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

    const normalizedStatus = String(existingEvent.status || '').trim().toLowerCase();
    if (!['pending approval', 'pending', 'approved'].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Only pending or approved upcoming events can be edited',
      });
    }

    const wasApproved = String(existingEvent.status || '').trim().toLowerCase() === 'approved';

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

    if (wasApproved && existingEvent.changeRequest?.status === 'pending') {
      updateData.changeRequest = {
        status: 'completed',
        requestedBy: existingEvent.changeRequest?.requestedBy || null,
        requestedAt: existingEvent.changeRequest?.requestedAt || null,
        sections: existingEvent.changeRequest?.sections || '',
        details: existingEvent.changeRequest?.details || '',
        images: Array.isArray(existingEvent.changeRequest?.images)
          ? existingEvent.changeRequest.images.filter(Boolean)
          : [],
        resolvedAt: new Date(),
      };
    }

    const updated = await populateEvent(Event.findOneAndUpdate(
      { _id: eventId, isDeleted: false },
      { $set: updateData },
      { new: true, runValidators: true }
    ));

    if (wasApproved) {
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

    return res.status(200).json({ success: true, message: 'Event updated', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};
