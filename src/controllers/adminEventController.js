const Event = require('../models/event');
const {
  sendEventCreatedToHost,
  sendEventCreatedToEntity,
  sendEventModerationToHost,
} = require('../helper/eventEmailHelper');

const asValidDate = (value) => {
  if (!value) return null;
  const nextDate = value instanceof Date ? value : new Date(value);
  return Number.isNaN(nextDate.getTime()) ? null : nextDate;
};

const pad2 = (value) => String(value).padStart(2, '0');

const buildEventDateFields = ({ startDateTime, endDateTime, date, startTime, endTime } = {}) => {
  const normalizedStart = asValidDate(startDateTime);
  const normalizedEnd = asValidDate(endDateTime);

  if (date && startTime && endTime && normalizedStart && normalizedEnd) {
    return {
      startDateTime: normalizedStart,
      endDateTime: normalizedEnd,
      date,
      startTime,
      endTime,
    };
  }

  if (normalizedStart && normalizedEnd) {
    return {
      startDateTime: normalizedStart,
      endDateTime: normalizedEnd,
      date: normalizedStart.toISOString().slice(0, 10),
      startTime: `${pad2(normalizedStart.getUTCHours())}:${pad2(normalizedStart.getUTCMinutes())}`,
      endTime: `${pad2(normalizedEnd.getUTCHours())}:${pad2(normalizedEnd.getUTCMinutes())}`,
    };
  }

  if (date && startTime && endTime) {
    const derivedStart = asValidDate(`${date}T${startTime}`);
    let derivedEnd = asValidDate(`${date}T${endTime}`);

    if (derivedStart && derivedEnd && derivedEnd <= derivedStart) {
      derivedEnd = new Date(derivedEnd.getTime() + 24 * 60 * 60 * 1000);
    }

    if (derivedStart && derivedEnd) {
      return {
        startDateTime: derivedStart,
        endDateTime: derivedEnd,
        date,
        startTime,
        endTime,
      };
    }
  }

  return {
    startDateTime: null,
    endDateTime: null,
    date: date || '',
    startTime: startTime || '',
    endTime: endTime || '',
  };
};

const formatEventForClient = (eventDoc) => {
  const event = eventDoc?.toObject ? eventDoc.toObject({ virtuals: true }) : eventDoc || {};
  const venue = event.venue || null;
  const host = event.host || null;

  const address = venue?.address || null;
  const fullAddress =
    address?.formattedAddress ||
    [address?.street, address?.city, address?.state, address?.pincode, address?.country].filter(Boolean).join(', ');

  event.venueName = venue?.name || event.venueName || '';
  event.venueAddress = fullAddress || event.venueAddress || '';
  event.hostName = host?.name || event.hostName || '';
  event.venueApprovalStatus = event.venueApprovalStatus || 'Pending';
  event.images = Array.isArray(event.images)
    ? event.images.filter(Boolean)
    : event.image
      ? [event.image]
      : [];
  event.image = event.image || event.images[0] || null;
  const normalizedSchedule = buildEventDateFields(event);
  event.startDateTime = normalizedSchedule.startDateTime;
  event.endDateTime = normalizedSchedule.endDateTime;
  event.date = normalizedSchedule.date;
  event.startTime = normalizedSchedule.startTime;
  event.endTime = normalizedSchedule.endTime;
  event.adminNotes = event.adminNotes || event.internalNotes || '';
  event.venueNotes = event.venueNotes || '';

  event.location = {
    search: event.location?.search || address?.city || venue?.name || '',
    fullAddress: event.location?.fullAddress || fullAddress || '',
    city: event.location?.city || address?.city || '',
    state: event.location?.state || address?.state || '',
    postalCode: event.location?.postalCode || address?.pincode || '',
  };

  return event;
};

const populateAttendees = {
  path: 'attendees',
  populate: { path: 'user', select: 'name email profile_img' },
};

const isEventPast = (event = {}) => {
  const eventEnd = asValidDate(event.endDateTime) || buildEventDateFields(event).endDateTime;
  if (!eventEnd) return false;

  return eventEnd.getTime() < Date.now();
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
      date,
      startTime,
      endTime,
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
      date,
      startTime,
      endTime,
    });
    const nextAdminNotes =
      typeof adminNotes === 'string'
        ? adminNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : '';

    const newEvent = new Event({
      title,
      tagline: tagline || '',
      description,
      category: Array.isArray(category) ? category : category ? [category] : [],
      startDateTime: normalizedSchedule.startDateTime,
      endDateTime: normalizedSchedule.endDateTime,
      date: normalizedSchedule.date,
      startTime: normalizedSchedule.startTime,
      endTime: normalizedSchedule.endTime,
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
      internalNotes: nextAdminNotes,
      adminNotes: nextAdminNotes,
      venueNotes: typeof venueNotes === 'string' ? venueNotes : '',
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

    const parsedPage = page ? Number(page) : 1;
    const parsedLimit = limit ? Number(limit) : 50;
    const skip = (parsedPage - 1) * parsedLimit;

    const events = await populateEvent(Event.find(query)).sort({ createdAt: -1 });

    const dateFilteredEvents =
      dateFilter === 'past'
        ? events.filter((event) => isEventPast(event))
        : dateFilter === 'active'
          ? events.filter((event) => !isEventPast(event))
          : events;
    const total = dateFilteredEvents.length;
    const paginatedEvents = dateFilteredEvents.slice(skip, skip + parsedLimit);

    return res.status(200).json({
      success: true,
      data: paginatedEvents.map(formatEventForClient),
      count: paginatedEvents.length,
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
    const nextAdminNotes =
      typeof adminNotes === 'string'
        ? adminNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : null;
    if (nextAdminNotes !== null) {
      event.adminNotes = nextAdminNotes;
      event.internalNotes = nextAdminNotes;
    }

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
    const nextAdminNotes =
      typeof adminNotes === 'string'
        ? adminNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : null;
    if (nextAdminNotes !== null) {
      event.adminNotes = nextAdminNotes;
      event.internalNotes = nextAdminNotes;
    }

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
    const nextAdminNotes =
      typeof adminNotes === 'string'
        ? adminNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : null;
    if (nextAdminNotes !== null) {
      event.adminNotes = nextAdminNotes;
      event.internalNotes = nextAdminNotes;
    }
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

    if (!['Pending Approval', 'Pending'].includes(existingEvent.status)) {
      return res.status(400).json({
        success: false,
        message: 'Only pending upcoming events can be edited',
      });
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
      updateData.date = normalizedSchedule.date;
      updateData.startTime = normalizedSchedule.startTime;
      updateData.endTime = normalizedSchedule.endTime;
    }

    const updated = await populateEvent(Event.findOneAndUpdate(
      { _id: eventId, isDeleted: false },
      { $set: updateData },
      { new: true, runValidators: true }
    ));

    return res.status(200).json({ success: true, message: 'Event updated', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

