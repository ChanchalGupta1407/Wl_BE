const mongoose = require('mongoose');
const Entity = require('../models/entity');
const User = require('../models/user');
const { calculateEventPrice } = require('../services/eventPricingService');
const { notifyUserJoinedEvent } = require('../helper/eventEmailHelper');
const logger = require('../utils/logger');
const { buildEventDateFields } = require('../utils/eventUtils');
const qrcode = require('qrcode');
const { uploadStreamToS3 } = require('./s3Uploader');
const toPaise = (value) => Math.round(Number(value || 0) * 100);

const assertEventPricingIntegrity = async (event, transaction, bookedSeats) => {
  // Re-price against the SAME tier the order was created for. Without this the recompute falls
  // back to ticketTiers[0], so every purchase of a non-first tier is rejected here — after
  // Razorpay has already captured the money, inside the transaction, leaving no registration
  // and no refund.
  const expectedPricing = await calculateEventPrice(event, bookedSeats, {
    couponCode: transaction?.metadata?.couponCode || '',
    ticketTierId: transaction?.metadata?.ticketTierId || null,
    ticketCategory: transaction?.metadata?.ticketCategory || null,
  });

  if (toPaise(expectedPricing.amount) !== toPaise(transaction?.amount)) {
    throw new Error('Pricing changed for this event. Please start checkout again.');
  }

  // Validate transaction pricing snapshot if available.
  const snapshotSubtotal = transaction?.metadata?.subtotal;
  if (
    snapshotSubtotal !== undefined &&
    toPaise(expectedPricing.subtotal) !== toPaise(snapshotSubtotal)
  ) {
    throw new Error('Pricing snapshot mismatch. Please start checkout again.');
  }

  const snapshotSeatPrice = transaction?.metadata?.seatPrice;
  if (
    snapshotSeatPrice !== undefined &&
    toPaise(expectedPricing.seatPrice) !== toPaise(snapshotSeatPrice)
  ) {
    throw new Error('Seat pricing changed. Please start checkout again.');
  }

  const snapshotCouponDiscount = transaction?.metadata?.couponDiscount;
  if (
    snapshotCouponDiscount !== undefined &&
    toPaise(expectedPricing.couponDiscount || 0) !== toPaise(snapshotCouponDiscount)
  ) {
    throw new Error('Coupon discount changed. Please start checkout again.');
  }
};

const maybeNotifyEventJoin = (result, userId) => {
  if (!result?.success || !result?.sendJoinEmail) {
    if (result?.success) {
      logger.info(
        `[EVENT_EMAIL] Skipping join email for userId: ${userId} - sendJoinEmail is false`,
      );
    }
    return;
  }

  if (!result?.data?.registration) {
    logger.warn(
      `[EVENT_EMAIL] Skipping join email — result.data.registration is missing | userId: ${userId} | message: "${result?.message}" | dataKeys: ${Object.keys(result?.data || {}).join(',')}`,
    );
    return;
  }

  if (!userId) {
    logger.warn('[EVENT_EMAIL] Skipping join email — userId is missing');
    return;
  }

  const reg = result.data.registration;
  const eid = reg.eventId?._id ?? reg.eventId;
  const qrCodeBase64 = result.data.qrCodeBase64;

  // Run the S3 upload and email sending asynchronously
  (async () => {
    try {
      let finalQrCodeSrc = qrCodeBase64;

      if (qrCodeBase64 && qrCodeBase64.startsWith('data:image')) {
        try {
          const qrData = JSON.stringify({ registrationId: reg._id, eventId: eid });
          const qrBuffer = await qrcode.toBuffer(qrData);
          const fileName = `qr-codes/qr-${reg._id}-${Date.now()}.png`;

          const s3Result = await uploadStreamToS3(qrBuffer, fileName, 'image/png', false);
          finalQrCodeSrc = s3Result.Location;
        } catch (s3Error) {
          logger.error(
            `[EVENT_EMAIL] S3 Upload failed for QR code, falling back to base64 | error: ${s3Error.message}`,
          );
          // Keep finalQrCodeSrc as base64
        }
      }

      await notifyUserJoinedEvent(eid, userId, reg.bookedSeats || 1, finalQrCodeSrc);
    } catch (err) {
      logger.error(
        `[EVENT_EMAIL] Failed to send join email | userId: ${userId} | eventId: ${eid} | error: ${err.message}`,
      );
    }
  })();
};

/**
 * Validates the event venue payload
 */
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

  if (!/^[a-zA-Z0-9\s-]+$/.test(trimmedPostalCode) || trimmedPostalCode.length > 20) {
    return 'Please enter a valid Zip/Postal Code';
  }

  return null;
};

/**
 * Resolves a venue ID or manual details to a normalized venue link
 */
const resolveEventVenueLink = async ({ venueId, venueName, location } = {}) => {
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

/**
 * Checks if a user is eligible to join an event
 */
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

/**
 * Resolves the user object for event joining
 */
const resolveEventJoinUser = async ({ requestUser, userId, session } = {}) => {
  if (!userId) {
    return requestUser;
  }

  const query = User.findById(userId);
  if (session) {
    query.session(session);
  }

  return (await query) || requestUser;
};

/**
 * Derives the event source based on user role
 */
const deriveEventSource = (userRole) => {
  if (userRole === 'admin') return 'admin';
  if (userRole === 'entity_manager') return 'entity_manager';
  if (userRole === 'professional') return 'professional';
  return 'event';
};

const getStringOrDefault = (value, defaultValue = '') =>
  typeof value === 'string' ? value : defaultValue;

/**
 * Normalizes event payload properties for creation and updates.
 * Applies date normalizations, image normalizations, and capacity checks.
 */
const normalizeEventPayload = (updateData = {}) => {
  const normalizedData = { ...updateData };
  delete normalizedData._id;
  delete normalizedData.id;

  // 1. Normalize images
  if ('images' in normalizedData || 'image' in normalizedData) {
    const normalizedImages = Array.isArray(normalizedData.images)
      ? normalizedData.images.filter(Boolean)
      : normalizedData.image
        ? [normalizedData.image]
        : [];

    normalizedData.images = normalizedImages;
    normalizedData.image = normalizedImages[0] || normalizedData.image || null;
  }

  // 2. Normalize dates
  if (
    'startDateTime' in normalizedData ||
    'endDateTime' in normalizedData ||
    'date' in normalizedData ||
    'startTime' in normalizedData ||
    'endTime' in normalizedData
  ) {
    const normalizedSchedule = buildEventDateFields({
      startDateTime: normalizedData.startDateTime,
      endDateTime: normalizedData.endDateTime,
      date: normalizedData.date,
      startTime: normalizedData.startTime,
      endTime: normalizedData.endTime,
    });

    normalizedData.startDateTime = normalizedSchedule.startDateTime;
    normalizedData.endDateTime = normalizedSchedule.endDateTime;
  }

  delete normalizedData.date;
  delete normalizedData.startTime;
  delete normalizedData.endTime;

  // 3. Normalize capacity
  if ('capacity' in normalizedData && normalizedData.capacity !== undefined) {
    const normalizedCapacity = Number(normalizedData.capacity);
    if (!Number.isFinite(normalizedCapacity) || normalizedCapacity < 1) {
      throw new Error('capacity must be a number >= 1');
    }
    normalizedData.capacity = normalizedCapacity;
  }

  // 4. Normalize isVipOnly
  if ('isVipOnly' in normalizedData) {
    normalizedData.isVipOnly = normalizedData.isVipOnly === 'true' || normalizedData.isVipOnly === true;
  }

  return normalizedData;
};

module.exports = {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
  validateEventVenuePayload,
  resolveEventVenueLink,
  ensureEventJoinEligibility,
  resolveEventJoinUser,
  deriveEventSource,
  getStringOrDefault,
  normalizeEventPayload,
};
