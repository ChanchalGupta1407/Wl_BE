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
  asValidDate,
  pad2,
  buildEventDateFields,
  formatEventForClient,
  isEventPast,
} = require('../utils/eventUtils');
const {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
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

const populateAttendees = {
  path: 'attendees',
  populate: { path: 'user', select: 'name email profile_img' },
};

const publicPopulateAttendees = {
  path: 'attendees',
  populate: { path: 'user', select: 'name profile_img' },
};

const getStringOrDefault = (value, defaultValue = '') =>
  typeof value === 'string' ? value : defaultValue;

const deriveEventSource = (userRole) => {
  if (userRole === 'admin') return 'admin';
  if (userRole === 'entity_manager') return 'entity_manager';
  if (userRole === 'professional') return 'professional';
  return 'event';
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

const resolveEventVenueLink = async ({ venueId, venueName, location } = {}) => {
  const hasManualVenueDetails = Boolean(
    String(venueName || '').trim() ||
      String(location?.fullAddress || '').trim() ||
      String(location?.search || '').trim(),
  );

  if (venueId === null) {
    return { normalizedVenueId: null, hasManualVenueDetails };
  }

  if (!venueId) {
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

const ensureEventJoinEligibility = ({ event, user, userId }) => {
  const normalizedRole = String(user?.role || '')
    .toLowerCase()
    .trim();

  if (normalizedRole !== 'professional') {
    throw new Error('Only working professionals can join events.');
  }

  if (String(event?.hostId || '') === String(userId || '')) {
    throw new Error(
      'You cannot join your own event with the same account. Please use a different account.',
    );
  }
};

const resolveEventJoinUser = async ({ requestUser, userId, session } = {}) => {
  if (requestUser?.role) {
    return requestUser;
  }

  if (!userId) {
    return requestUser;
  }

  const query = User.findById(userId);
  if (session) {
    query.session(session);
  }

  return (await query) || requestUser;
};

// Create a new event
exports.createEvent = async (req, res, next) => {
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
      highlights,
      location,
      visibility,
    } = req.body;

    const hostId = req.user.user_id;

    // Enforce profile completion for professionals
    const userObject = await User.findById(hostId);
    if (!isProfessionalProfileComplete(userObject)) {
      return res.status(403).json({
        success: false,
        message: 'Please complete your profile before creating an event.',
      });
    }

    const normalizedCapacity = Number(capacity);
    if (!Number.isFinite(normalizedCapacity) || normalizedCapacity < 1) {
      return res.status(400).json({ success: false, message: 'capacity must be a number >= 1' });
    }

    const venueResolution = await resolveEventVenueLink({
      venueId,
      venueName: req.body?.venueName,
      location,
    });
    if (venueResolution.error) {
      return res
        .status(venueResolution.error.status)
        .json({ success: false, message: venueResolution.error.message });
    }
    const normalizedVenueId = venueResolution.normalizedVenueId;
    const venueValidationError = validateEventVenuePayload({
      normalizedVenueId,
      venueName: req.body?.venueName,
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
      remainingSeats: normalizedCapacity, // initially full capacity
      pricingType: pricingType || (Number(price) > 0 ? 'Paid' : 'Free'),
      price: Number(price) || 0,
      rules: rules || '',
      venueId: normalizedVenueId,
      venueName: getStringOrDefault(req.body?.venueName),
      venueAddress: getStringOrDefault(req.body?.venueAddress),
      hostId,
      createdBy: hostId,
      image: primaryImage,
      images: normalizedImages,
      status: req.user?.role === 'admin' ? 'Approved' : 'Pending Approval',
      venueApprovalStatus: req.user?.role === 'admin' ? 'Approved' : 'Pending',
      internalNotes: getStringOrDefault(internalNotes),
      adminNotes: getStringOrDefault(adminNotes),
      venueNotes: getStringOrDefault(venueNotes),
      groupingOffers: Array.isArray(groupingOffers) ? groupingOffers : [],
      questionnaire: typeof questionnaire === 'string' ? questionnaire : '',
      coupons: Array.isArray(coupons) ? coupons : [],
      highlights: Array.isArray(highlights) ? highlights : [],
      location: location || {
        search: '',
        fullAddress: '',
        city: '',
        state: '',
        postalCode: '',
      },
      visibility: visibility || 'public',
      source: deriveEventSource(req.user?.role),
    });

    await newEvent.save();

    const populated = await Event.findById(newEvent._id)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role');

    res.status(201).json({
      success: true,
      message: 'Event created and pending approval',
      data: formatEventForClient(populated),
    });

    void sendEventCreatedToHost(newEvent._id);
  } catch (error) {
    next(error);
  }
};

// Get all events with filters
exports.getEvents = async (req, res, next) => {
  try {
    const { venueId, category, hostId, page = 1, limit = 20 } = req.query;

    // Public listing: only approved + public events should be visible to others.

    // Public listing: admin-approved public events should be visible even if
    // venue/entity review is still pending.
    // Admin moderation uses separate endpoints under `/api/admin`.
    let query = {
      isDeleted: false,
      visibility: 'public',
      status: 'Approved',
      // Venue approval is optional for now
      // venueApprovalStatus: 'Approved',
    };

    if (venueId) query.venueId = venueId;
    // Keep `status`/`visibility` from public queries ignored to avoid leaking pending/private events.
    if (category) query.category = { $in: [category] };
    if (hostId) query.hostId = hostId;

    const parsedPage = Number(page) || 1;
    const parsedLimit = Number(limit) || 20;
    const skip = (parsedPage - 1) * parsedLimit;

    const eventsQuery = Event.find(query)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate(publicPopulateAttendees)
      .sort({ startDateTime: 1 });

    const [events, total] = await Promise.all([
      parsedLimit > 0 ? eventsQuery.skip(skip).limit(parsedLimit) : [],
      Event.countDocuments(query),
    ]);

    await Promise.all(events.map((event) => syncEventRemainingSeats(event)));

    res.status(200).json({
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

// Get single event by ID
exports.getEventById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const populatePaths = {
      path: 'venue',
      select: 'name address location images keyHighlights',
      populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
    };

    const publicEvent = await Event.findOne({
      _id: id,
      isDeleted: false,
      visibility: 'public',
      status: 'Approved',
    })
      .populate(populatePaths)
      .populate('host', 'name email profile_img role')
      .populate(publicPopulateAttendees);

    if (publicEvent) {
      await syncEventRemainingSeats(publicEvent);
      return res.status(200).json({
        success: true,
        data: formatEventForClient(publicEvent),
      });
    }

    const user = req.user;
    if (!user?.user_id) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const managedEvent = await Event.findOne({
      _id: id,
      isDeleted: false,
    })
      .populate(populatePaths)
      .populate('host', 'name email profile_img role')
      .populate({
        path: 'attendees',
        populate: { path: 'user', select: 'name email profile_img' },
      });

    if (!managedEvent) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const uid = user.user_id.toString();
    const isAdmin = user.role === 'admin';
    const isHost = managedEvent.hostId?.toString() === uid;
    const venueId = managedEvent.venueId?.toString();
    const userEntityId = user.entity_id?.toString();
    const isVenueManager =
      user.role === 'entity_manager' && userEntityId && venueId === userEntityId;

    if (!(isAdmin || isHost || isVenueManager)) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    await syncEventRemainingSeats(managedEvent);

    return res.status(200).json({
      success: true,
      data: formatEventForClient(managedEvent),
    });
  } catch (error) {
    next(error);
  }
};

// Update an Event (also used for approving/rejecting)
exports.updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updateData = { ...(req.body || {}) };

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

    // Check if the event exists
    const event = await Event.findById(id);
    if (!event || event.isDeleted) {
      return res.status(404).json({ success: false, message: 'Event not found' });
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
      return res
        .status(403)
        .json({ success: false, message: 'Not authorized to update this event' });
    }

    if (isHost) {
      // Hosts can only edit while the event is pending/rejected, and cannot directly change moderation state.
      if (!['Pending Approval', 'Rejected'].includes(event.status)) {
        return res.status(403).json({
          success: false,
          message: `Event cannot be edited while status is ${event.status}`,
        });
      }

      // Prevent hosts from tampering with moderation/seat bookkeeping.
      // Any meaningful changes should re-trigger approval.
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
          return res
            .status(venueResolution.error.status)
            .json({ success: false, message: venueResolution.error.message });
        }

        nextEventPatch.venueId = venueResolution.normalizedVenueId;

        const venueValidationError = validateEventVenuePayload({
          normalizedVenueId: venueResolution.normalizedVenueId,
          venueName: hostEditable?.venueName ?? event.venueName,
          location: hostEditable?.location ?? event.location,
        });
        if (venueValidationError) {
          return res.status(400).json({ success: false, message: venueValidationError });
        }
      }

      // Allow capacity edits only when there are no existing registrations.
      // This keeps `remainingSeats` consistent with existing bookings.
      if (hostCapacity !== undefined) {
        const normalizedCapacity = Number(hostCapacity);
        if (!Number.isFinite(normalizedCapacity) || normalizedCapacity < 1) {
          return res
            .status(400)
            .json({ success: false, message: 'capacity must be a number >= 1' });
        }

        const registrationsCount = await EventRegistration.countDocuments({ eventId: id });
        if (registrationsCount > 0) {
          return res.status(403).json({
            success: false,
            message: 'Capacity cannot be changed after registrations have been made',
          });
        }

        nextEventPatch.capacity = normalizedCapacity;
        nextEventPatch.remainingSeats = normalizedCapacity;
      }

      const updatedEvent = await Event.findByIdAndUpdate(
        id,
        {
          $set: {
            ...nextEventPatch,
          },
        },
        { new: true, runValidators: true },
      )
        .populate('venue', 'name address')
        .populate('host', 'name email profile_img role');

      return res.status(200).json({
        success: true,
        message: 'Event updated and resubmitted for approval',
        data: formatEventForClient(updatedEvent),
      });
    }

    if (isVenueManager && !isAdmin) {
      if (isEventPast(event)) {
        return res.status(400).json({
          success: false,
          message: 'Past events cannot be edited',
        });
      }

      if (event.status !== 'Pending Approval' || event.venueApprovalStatus !== 'Pending') {
        return res.status(403).json({
          success: false,
          message: 'Only pending venue review requests can be edited',
        });
      }

      const registrationsCount = await EventRegistration.countDocuments({ eventId: id });
      if (registrationsCount > 0) {
        return res.status(403).json({
          success: false,
          message: 'Event cannot be edited after registrations have been made',
        });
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
        const normalizedCapacity = Number(updateData.capacity);
        if (!Number.isFinite(normalizedCapacity) || normalizedCapacity < 1) {
          return res
            .status(400)
            .json({ success: false, message: 'capacity must be a number >= 1' });
        }

        nextEventPatch.capacity = normalizedCapacity;
        nextEventPatch.remainingSeats = normalizedCapacity;
      }

      const updatedEvent = await Event.findByIdAndUpdate(
        id,
        {
          $set: {
            ...nextEventPatch,
          },
        },
        { new: true, runValidators: true },
      )
        .populate('venue', 'name address')
        .populate('host', 'name email profile_img role');

      return res.status(200).json({
        success: true,
        message: 'Event updated for venue review',
        data: formatEventForClient(updatedEvent),
      });
    }

    // Admin can update any field (including moderation state/internal notes) via this route.
    // For approve/reject flows, prefer the dedicated `/api/admin/events/:id/approve|reject` endpoints.

    const updatedEvent = await Event.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true, runValidators: true },
    )
      .populate('venue', 'name address')
      .populate('host', 'name email profile_img role');

    res.status(200).json({
      success: true,
      message: 'Event updated successfully',
      data: formatEventForClient(updatedEvent),
    });
  } catch (error) {
    next(error);
  }
};

// Register for an Event
exports.registerForEvent = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(async (session) => {
      const { id: eventId } = req.params;
      const { bookedSeats = 1, paymentMethod = '', couponCode = '' } = req.body;
      const userId = req.user.user_id;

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

      // Pre-check for seat availability
      const { remainingSeats: currentRemaining } = await syncEventRemainingSeats(event, session);
      if (currentRemaining < normalizedBookedSeats) {
        throw new Error('Not enough seats available');
      }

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

    res.status(201).json(result);
    maybeNotifyEventJoin(result, req.user?.user_id);
  } catch (error) {
    // Return custom 400 for generic validation errors
    const message = (error?.message || '').toLowerCase();
    if (
      message.includes('only working professionals can join events') ||
      message.includes('cannot join your own event')
    ) {
      return res.status(403).json({ success: false, message: error.message });
    }
    if (
      error?.code === 11000 ||
      message.includes('duplicate') ||
      message.includes('seats') ||
      message.includes('coupon') ||
      message.includes('not open') ||
      message.includes('already')
    ) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  } finally {
    await session.endSession();
  }
};

// Get User's Events (Hosted and Joined)
exports.getMyEvents = async (req, res, next) => {
  try {
    const userId = req.user.user_id;

    // 1. Get Hosted Events (show all events hosted by current user, regardless of venue audit state)
    const hostedEvents = await Event.find({ hostId: userId, isDeleted: false })
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights status activity_status audit_status',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate({
        path: 'attendees',
        populate: { path: 'user', select: 'name email profile_img' },
      })
      .sort({ startDateTime: 1 });

    const filteredHostedEvents = hostedEvents;
    await Promise.all(filteredHostedEvents.map((event) => syncEventRemainingSeats(event)));

    // 2. Get Joined Events
    const registrations = await EventRegistration.find({ userId })
      .populate({
        path: 'event',
        match: { isDeleted: false },
        populate: [
          {
            path: 'venue',
            select:
              'name address location images keyHighlights status activity_status audit_status',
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
        .map((registration) => registration.event)
        .filter(Boolean)
        .map((event) => syncEventRemainingSeats(event)),
    );

    // Filter out registrations where event might have been deleted
    const joinedEvents = registrations
      .filter((reg) => reg.event != null)
      // Format the structure to look nice for frontend
      .map((reg) => ({
        ...formatEventForClient(reg.event),
        joinedStatus: reg.joinedStatus,
        bookedSeats: reg.bookedSeats,
        totalAmount: reg.totalAmount,
        paymentMethod: reg.paymentMethod,
        paymentStatus: reg.paymentStatus,
        registrationId: reg._id,
      }));

    res.status(200).json({
      success: true,
      data: {
        hosted: filteredHostedEvents.map(formatEventForClient),
        joined: joinedEvents,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.requestEventChange = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { sections = '', requestedFields = [], images = [] } = req.body || {};
    const userId = req.user?.user_id;

    const event = await Event.findById(eventId);
    if (!event || event.isDeleted) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    if (String(event.hostId) !== String(userId)) {
      return res
        .status(403)
        .json({ success: false, message: 'Only the event host can request changes' });
    }

    if (event.status !== 'Approved') {
      return res.status(400).json({
        success: false,
        message: 'Change requests are available only for approved events',
      });
    }

    if (isEventPast(event)) {
      return res
        .status(400)
        .json({ success: false, message: 'Past events cannot request changes' });
    }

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
      return res.status(400).json({
        success: false,
        message: 'Please provide at least one requested field or image',
      });
    }

    event.changeRequest = {
      status: 'pending',
      requestedBy: userId,
      requestedAt: new Date(),
      sections: Array.isArray(sections)
        ? sections
            .map((section) => String(section || '').trim())
            .filter(Boolean)
            .join(', ')
        : String(sections || '').trim(),
      details: normalizedRequestedFields
        .map((field) => `${field.label}: ${field.value}`)
        .join('\n'),
      requestedFields: normalizedRequestedFields,
      images: normalizedImages,
      resolvedAt: null,
    };

    await event.save();

    const admins = await User.find({ role: 'admin', isDeleted: false }).select('_id');
    const notificationMessage =
      `${event.title} has a new change request from the host.` +
      (normalizedRequestedFields.length
        ? ` Fields: ${normalizedRequestedFields.map((field) => field.label).join(', ')}.`
        : event.changeRequest.sections
          ? ` Sections: ${event.changeRequest.sections}.`
          : '');

    await Promise.all(
      admins.map((admin) =>
        createAndQueueNotification(
          admin._id,
          NOTIFICATION_TYPES.GENERAL,
          'general_notification',
          { message: notificationMessage },
          'Event change request',
          notificationMessage,
          { eventId: event._id.toString() },
          null,
          'Event change request',
          'general_notification',
          { message: notificationMessage },
        ),
      ),
    );

    void sendEventChangeRequestToAdmins(eventId, event.changeRequest);

    const populated = await Event.findById(eventId)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate({
        path: 'attendees',
        populate: { path: 'user', select: 'name email profile_img' },
      });

    return res.status(200).json({
      success: true,
      message: 'Change request sent to admin successfully',
      data: formatEventForClient(populated),
    });
  } catch (error) {
    next(error);
  }
};

// Get events pending approval for entity manager's venue
exports.getVenuePendingEvents = async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const userRole = req.user.role;
    const userEntityId = req.user.entity_id;

    // Only allow entity managers to access this endpoint
    if (userRole !== 'entity_manager') {
      return res.status(403).json({
        success: false,
        message: 'Only entity managers can access venue pending events',
      });
    }

    // Check if user has an associated entity
    if (!userEntityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity manager must have an associated entity',
      });
    }

    const { page = 1, limit = 50 } = req.query;
    const parsedPage = Number(page) || 1;
    const parsedLimit = Number(limit) || 50;
    const skip = (parsedPage - 1) * parsedLimit;

    // Get events pending approval at this entity manager's venue
    const query = {
      venueId: userEntityId,
      isDeleted: false,
      status: { $in: ['Pending Approval', 'Approved'] },
      venueApprovalStatus: { $ne: 'Rejected' },
    };

    const eventsQuery = Event.find(query)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate(populateAttendees)
      .sort({ createdAt: -1 });

    const [events, total] = await Promise.all([
      eventsQuery.skip(skip).limit(parsedLimit),
      Event.countDocuments(query),
    ]);

    res.status(200).json({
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

// Approve event for entity manager's venue
exports.approveVenueEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { venueNotes, internalNotes, visibility } = req.body || {};
    const userRole = req.user.role;
    const userEntityId = req.user.entity_id;

    // Only allow entity managers to access this endpoint
    if (userRole !== 'entity_manager') {
      return res.status(403).json({
        success: false,
        message: 'Only entity managers can approve events',
      });
    }

    // Check if user has an associated entity
    if (!userEntityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity manager must have an associated entity',
      });
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    // Check if the event belongs to this entity manager's venue
    if (!event.venueId || event.venueId.toString() !== userEntityId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only approve events at your venue',
      });
    }

    if (isEventPast(event)) {
      return res.status(400).json({
        success: false,
        message: 'Past events cannot be approved',
      });
    }

    // Check if event is in pending status
    if (event.status !== 'Pending Approval') {
      return res.status(400).json({
        success: false,
        message: 'Event is not pending approval',
      });
    }

    event.venueApprovalStatus = 'Approved';
    event.visibility = visibility || event.visibility || 'public';
    const nextVenueNotes =
      typeof venueNotes === 'string'
        ? venueNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : null;
    if (nextVenueNotes !== null) {
      event.venueNotes = nextVenueNotes;
    }

    await event.save();

    const updated = await Event.findById(eventId)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate(populateAttendees);

    void sendEventModerationToHost(eventId, {
      decision: 'approved',
      source: 'venue',
      pendingAdminReview: true,
      notes: nextVenueNotes || '',
    });

    return res.status(200).json({
      success: true,
      message: 'Venue approved event and sent it to admin review',
      data: formatEventForClient(updated),
    });
  } catch (error) {
    next(error);
  }
};

// Reject event for entity manager's venue
exports.rejectVenueEvent = async (req, res, next) => {
  try {
    const { id: eventId } = req.params;
    const { venueNotes, internalNotes, visibility } = req.body || {};
    const userRole = req.user.role;
    const userEntityId = req.user.entity_id;

    // Only allow entity managers to access this endpoint
    if (userRole !== 'entity_manager') {
      return res.status(403).json({
        success: false,
        message: 'Only entity managers can reject events',
      });
    }

    // Check if user has an associated entity
    if (!userEntityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity manager must have an associated entity',
      });
    }

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    // Check if the event belongs to this entity manager's venue
    if (!event.venueId || event.venueId.toString() !== userEntityId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You can only reject events at your venue',
      });
    }

    if (isEventPast(event)) {
      return res.status(400).json({
        success: false,
        message: 'Past events cannot be rejected',
      });
    }

    // Check if event is in pending status
    if (event.status !== 'Pending Approval') {
      return res.status(400).json({
        success: false,
        message: 'Event is not pending approval',
      });
    }

    event.venueApprovalStatus = 'Rejected';
    event.status = 'Rejected';
    event.visibility = visibility || 'private';
    const nextVenueNotes =
      typeof venueNotes === 'string'
        ? venueNotes
        : typeof internalNotes === 'string'
          ? internalNotes
          : null;
    if (nextVenueNotes !== null) {
      event.venueNotes = nextVenueNotes;
    }

    await event.save();

    const updated = await Event.findById(eventId)
      .populate({
        path: 'venue',
        select: 'name address location images keyHighlights',
        populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
      })
      .populate('host', 'name email profile_img role')
      .populate(populateAttendees);

    void sendEventModerationToHost(eventId, {
      decision: 'rejected',
      source: 'venue',
      notes: nextVenueNotes || '',
    });

    return res
      .status(200)
      .json({ success: true, message: 'Event rejected', data: formatEventForClient(updated) });
  } catch (error) {
    next(error);
  }
};

// =======================
//   Event Payment Methods
// =======================

// Calculate event pricing preview for UI display
exports.calculateEventPrice = async (req, res, next) => {
  try {
    const { eventId, bookedSeats = 1, couponCode = '' } = req.body;
    const userId = req.user?.user_id;
    const event = await Event.findById(eventId);
    const joinUser = await resolveEventJoinUser({
      requestUser: req.user,
      userId,
    });
    if (!event || event.isDeleted) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    ensureEventJoinEligibility({
      event,
      user: joinUser,
      userId,
    });

    if (event.status !== 'Approved') {
      return res
        .status(400)
        .json({ success: false, message: 'Event is not available for registration' });
    }

    const pricing = calculateEventPrice(event, bookedSeats, { couponCode });
    return res.status(200).json({
      success: true,
      message: 'Event price calculated successfully',
      data: {
        bookedSeats: pricing.bookedSeats,
        seatPrice: pricing.seatPrice,
        subtotal: pricing.subtotal,
        couponCode: pricing.couponCode,
        couponDiscount: pricing.couponDiscount,
        groupOfferPeople: pricing.groupOfferPeople,
        finalAmount: pricing.amount,
      },
    });
  } catch (error) {
    const message = String(error?.message || '').toLowerCase();
    if (
      message.includes('only working professionals can join events') ||
      message.includes('cannot join your own event')
    ) {
      return res.status(403).json({ success: false, message: error.message });
    }
    if (message.includes('coupon') || message.includes('bookedseats')) {
      return res.status(400).json({ success: false, message: error.message });
    }
    return next(error);
  }
};

// Create payment order for event registration
exports.createEventPaymentOrder = async (req, res, next) => {
  try {
    const { currency = 'INR', eventId, bookedSeats = 1, couponCode = '' } = req.body;

    const userId = req.user?.user_id;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'User not authenticated. Please log in again.',
      });
    }

    const joinUser = await resolveEventJoinUser({
      requestUser: req.user,
      userId,
    });

    if (
      String(joinUser?.role || '')
        .toLowerCase()
        .trim() !== 'professional'
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only working professionals can join events.',
      });
    }

    // Validate event exists and is available for registration
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    ensureEventJoinEligibility({
      event,
      user: joinUser,
      userId,
    });

    if (event.status !== 'Approved') {
      return res
        .status(400)
        .json({ success: false, message: 'Event is not available for registration' });
    }

    const pricing = calculateEventPrice(event, bookedSeats, { couponCode });
    const { amount, bookedSeats: normalizedBookedSeats } = pricing;

    // Check if event has available seats
    const usedSeats = await getConfirmedBookedSeats(eventId);
    const remainingSeats = Math.max(Number(event.capacity || 0) - usedSeats, 0);
    if (remainingSeats < normalizedBookedSeats) {
      return res.status(400).json({ success: false, message: 'Not enough seats available' });
    }

    logger.info(
      `[EVENT_PAYMENT] [${new Date().toISOString()}] Action: createEventPaymentOrder | User: ${userId} | Event: ${eventId} | Amount: ${amount}`,
    );

    // Create Razorpay order or fake order for free events
    let order;
    let transactionStatus = 'pending';

    if (amount > 0) {
      order = await razorpayService.createRazorpayOrder(amount, currency);
    } else {
      // If amount is 0, bypass Razorpay and simulate a successful order
      order = {
        id: `order_free_${Date.now()}`,
        amount: 0,
        currency: currency,
        status: 'captured',
      };
      transactionStatus = 'completed'; // Mark as completed if no payment is needed
    }

    // Create payment transaction record
    const transaction = new PaymentTransaction({
      user: userId,
      amount: amount,
      currency,
      orderId: order.id,
      status: transactionStatus,
      type: 'event_registration',
      metadata: {
        eventId,
        bookedSeats: normalizedBookedSeats,
        seatPrice: pricing.seatPrice,
        subtotal: pricing.subtotal,
        couponCode: pricing.couponCode,
        couponDiscount: pricing.couponDiscount,
        groupOfferPeople: pricing.groupOfferPeople,
      },
    });

    await transaction.save();

    res.status(200).json({
      success: true,
      message: 'Payment order created successfully',
      order,
      transactionId: transaction._id,
      finalAmount: amount,
    });
  } catch (error) {
    logger.error('Error creating event payment order:', error);
    const message = String(error?.message || '').toLowerCase();
    if (
      message.includes('only working professionals can join events') ||
      message.includes('cannot join your own event')
    ) {
      return res.status(403).json({ success: false, message: error.message });
    }
    if (message.includes('coupon') || message.includes('bookedseats')) {
      return res.status(400).json({ success: false, message: error.message });
    }
    next(error);
  }
};

// Verify payment and finalize event registration
exports.verifyEventPaymentAndRegister = async (req, res, next) => {
  const { orderId, paymentId, signature, transactionId } = req.body;

  // Handle free event registration
  const isFreeEvent = paymentId === 'FREE';
  if (isFreeEvent) {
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

        const transaction = await PaymentTransaction.findById(transactionId).session(session);
        if (!transaction) {
          throw new Error('Transaction not found');
        }
        if (String(transaction.user) !== String(userId)) {
          throw new Error('Transaction does not belong to the current user');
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
          const existingRegistration = await EventRegistration.findOne({
            eventId,
            userId,
          }).session(session);

          if (existingRegistration) {
            return {
              success: true,
              message: 'Already registered for this event',
              data: { registration: existingRegistration },
            };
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
        await syncEventRemainingSeats(event, session);

        // Check seat availability again
        if (event.remainingSeats < bookedSeats) {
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
          paymentStatus: 'Free',
          paymentMethod: 'free',
          joinedStatus: 'Confirmed',
          paidAmount: transaction.amount,
        });

        await registration.save({ session });

        await reserveEventSeats(event, bookedSeats, session);

        logger.info(
          `[EVENT_PAYMENT] [${new Date().toISOString()}] Action: verifyEventPaymentAndRegister | User: ${userId} | Event: ${event._id} | Registration: ${registration._id} | Type: Free | SeatsBooked: ${bookedSeats} | RemainingSeats: ${event.remainingSeats}`,
        );

        return {
          success: true,
          message: 'Event registration completed successfully',
          data: {
            registration,
            transaction: {
              amount: transaction.amount,
              status: transaction.status,
              completedAt: transaction.completedAt,
            },
          },
        };
      });

      res.status(200).json(result);
      maybeNotifyEventJoin(result, req.user?.user_id);
    } catch (error) {
      logger.error('Error registering for free event:', error);
      const message = String(error?.message || '').toLowerCase();
      res
        .status(
          message.includes('only working professionals can join events') ||
            message.includes('cannot join your own event')
            ? 403
            : 400,
        )
        .json({
          success: false,
          message: error.message || 'Free event registration failed',
        });
    } finally {
      await session.endSession();
    }
    return;
  }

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
        // Check if registration already exists
        const existingRegistration = await EventRegistration.findOne({
          eventId,
          userId,
        }).session(session);

        if (existingRegistration) {
          return {
            success: true,
            message: 'Already registered for this event',
            data: { registration: existingRegistration },
          };
        }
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

      const updatedEvent = await reserveEventSeats(event, bookedSeats, session);

      logger.info(
        `[EVENT_PAYMENT] [${new Date().toISOString()}] Action: verifyEventPaymentAndRegister | User: ${userId} | Event: ${event._id} | Registration: ${registration._id} | SeatsBooked: ${bookedSeats} | RemainingSeats: ${event.remainingSeats}`,
      );

      return {
        success: true,
        message: 'Event registration completed successfully',
        data: {
          registration,
          event: formatEventForClient(updatedEvent),
          transaction: {
            amount: transaction.amount,
            status: transaction.status,
            completedAt: transaction.completedAt,
          },
        },
      };
    });

    res.status(200).json(result);
    maybeNotifyEventJoin(result, req.user?.user_id);
  } catch (error) {
    logger.error('Error verifying event payment and registering:', error);
    const message = String(error?.message || '').toLowerCase();
    res
      .status(
        message.includes('only working professionals can join events') ||
          message.includes('cannot join your own event')
          ? 403
          : 400,
      )
      .json({
        success: false,
        message: error.message || 'Payment verification failed',
      });
  } finally {
    await session.endSession();
  }
};
exports.addEventHighlights = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { highlights } = req.body;
    const userId = req.user.user_id;
    const role = req.user.role;

    if (!Array.isArray(highlights)) {
      return res.status(400).json({ success: false, message: 'Highlights must be an array of image URLs' });
    }

    const event = await Event.findOne({ _id: id, isDeleted: false });
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const isHost = String(event.hostId) === String(userId);
    const isAdmin = role === 'admin';

    if (!isHost && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Only the host or admin can add highlights' });
    }

    const schedule = require('../utils/eventUtils').buildEventDateFields(event);
    if (!schedule || !schedule.endDateTime) {
       return res.status(400).json({ success: false, message: 'Invalid event schedule' });
    }

    const now = new Date();
    if (now <= schedule.endDateTime) {
      return res.status(400).json({ success: false, message: 'Highlights can only be added after the event is completed' });
    }

    event.highlights = [...new Set([...(event.highlights || []), ...highlights])];
    await event.save();

    res.status(200).json({
      success: true,
      message: 'Event highlights added successfully',
      data: { highlights: event.highlights }
    });
  } catch (error) {
    logger.error('Error adding event highlights:', error);
    next(error);
  }
};
