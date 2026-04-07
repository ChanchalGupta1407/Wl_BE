/**
 * Shared utility functions for event handling
 * All datetime fields stored in UTC. Frontend extracts local time for display.
 */

/**
 * Validates and normalizes a date value
 * @param {Date|string|null} value - Date value to validate
 * @returns {Date|null} Valid Date object or null
 */
const asValidDate = (value) => {
  if (!value) return null;
  const nextDate = value instanceof Date ? value : new Date(value);
  return Number.isNaN(nextDate.getTime()) ? null : nextDate;
};

/**
 * Pads a value to 2 digits with leading zeros
 * @param {number|string} value - Value to pad
 * @returns {string} Padded string
 */
const pad2 = (value) => String(value).padStart(2, '0');

const asLegacyDateTime = (date, time, fallbackTime) => {
  if (!date) return null;
  return asValidDate(`${date}T${time || fallbackTime}`);
};

/**
 * Builds normalized event date fields from datetime inputs
 * Converts input to UTC-based startDateTime/endDateTime
 * @param {Object} input - Object containing date/time fields
 * @param {Date|string} input.startDateTime - Start date time (will be stored as UTC)
 * @param {Date|string} input.endDateTime - End date time (will be stored as UTC)
 * @returns {Object} Normalized event date fields with UTC timestamps
 */
const buildEventDateFields = ({ startDateTime, endDateTime, date, startTime, endTime } = {}) => {
  const normalizedStart = asValidDate(startDateTime) || asLegacyDateTime(date, startTime, '00:00');
  let normalizedEnd = asValidDate(endDateTime) || asLegacyDateTime(date, endTime || startTime, '23:59');

  if (normalizedStart && normalizedEnd && normalizedEnd <= normalizedStart) {
    normalizedEnd = new Date(normalizedEnd.getTime() + 24 * 60 * 60 * 1000);
  }

  if (normalizedStart && normalizedEnd) {
    return {
      startDateTime: normalizedStart,
      endDateTime: normalizedEnd,
    };
  }

  return {
    startDateTime: null,
    endDateTime: null,
  };
};

/**
 * Formats an event document for client consumption
 * All datetimes are stored in UTC in database
 * Frontend will handle conversion to local time for display
 * @param {Object} eventDoc - Event document (Mongoose doc or plain object)
 * @returns {Object} Formatted event object
 */
const formatEventForClient = (eventDoc) => {
  const event = eventDoc?.toObject ? eventDoc.toObject({ virtuals: true }) : eventDoc || {};
  const venue = event.venue || null;
  const host = event.host || null;

  const address = venue?.address || null;
  const fullAddress =
    address?.formattedAddress ||
    [address?.street, address?.city, address?.state, address?.pincode, address?.country]
      .filter(Boolean)
      .join(', ');

  // Flatten fields your frontend event UI reads directly.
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

  // Ensure timestamps are valid Date objects (stored in UTC)
  const normalizedSchedule = buildEventDateFields(event);
  event.startDateTime = normalizedSchedule.startDateTime;
  event.endDateTime = normalizedSchedule.endDateTime;
  delete event.date;
  delete event.startTime;
  delete event.endTime;

  event.internalNotes = event.internalNotes || '';
  event.adminNotes = event.adminNotes || '';
  event.venueNotes = event.venueNotes || '';
  event.changeRequest = {
    status: event.changeRequest?.status || 'none',
    requestedBy: event.changeRequest?.requestedBy || null,
    requestedAt: event.changeRequest?.requestedAt || null,
    sections: event.changeRequest?.sections || '',
    details: event.changeRequest?.details || '',
    images: Array.isArray(event.changeRequest?.images)
      ? event.changeRequest.images.filter(Boolean)
      : [],
    resolvedAt: event.changeRequest?.resolvedAt || null,
  };

  event.location = {
    search: event.location?.search || address?.city || venue?.name || '',
    fullAddress: event.location?.fullAddress || fullAddress || '',
    city: event.location?.city || address?.city || '',
    state: event.location?.state || address?.state || '',
    postalCode: event.location?.postalCode || address?.pincode || '',
  };

  return event;
};

/**
 * Checks if an event has already passed
 * @param {Object} event - Event object
 * @returns {boolean} True if event has ended, false otherwise
 */
const isEventPast = (event = {}) => {
  const eventEnd = asValidDate(event.endDateTime);
  if (!eventEnd) return false;

  return eventEnd.getTime() < Date.now();
};

module.exports = {
  asValidDate,
  pad2,
  buildEventDateFields,
  formatEventForClient,
  isEventPast,
};
