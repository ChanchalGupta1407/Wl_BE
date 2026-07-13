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

/**
 * Parses a date value and sets it to the end of that day in IST (23:59:59.999 IST).
 * This ensures coupons/promos do not expire early on their final day.
 * IST is UTC+5:30, so 23:59:59 IST is 18:29:59 UTC.
 * @param {Date|string|null} value - Date value
 * @returns {Date|null} Date object set to IST midnight of the given day
 */
const parseEndOfDayIST = (value) => {
  if (!value) return null;
  const normalizedValue = String(value).trim();

  // Handling standard YYYY-MM-DD inputs from frontend datepickers
  const dateOnlyMatch = normalizedValue.match(/^(\d{4})-(\d{2})-(\d{2})(T\d.*)?$/);

  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    const ms = Date.UTC(Number(year), Number(month) - 1, Number(day), 18, 29, 59, 999);
    return Number.isNaN(ms) ? null : new Date(ms);
  }

  // Fallback for valid full date objects/strings
  const date = new Date(normalizedValue);
  if (Number.isNaN(date.getTime())) return null;

  const ms = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 18, 29, 59, 999);
  return new Date(ms);
};

/**
 * Parses a date and time string and returns a Date object in IST (UTC+5:30).
 * @param {string} date - Date in YYYY-MM-DD
 * @param {string} time - Time in HH:mm (24h)
 * @returns {Date|null}
 */
const parseDateTimeIST = (dateOrDateTime, maybeTime) => {
  if (!dateOrDateTime) return null;

  // Handle legacy (date, time) call if still used elsewhere
  if (maybeTime) {
    const dt = new Date(`${dateOrDateTime}T${maybeTime}:00+05:30`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // If it's already an ISO-like string with 'T'
  if (dateOrDateTime.includes('T')) {
    // If no timezone offset is present, assume +05:30
    const hasOffset =
      dateOrDateTime.includes('+') || (dateOrDateTime.split('T')[1] || '').includes('-');
    const val =
      hasOffset || dateOrDateTime.endsWith('Z') ? dateOrDateTime : `${dateOrDateTime}+05:30`;
    const dt = new Date(val);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // Handle YYYY-MM-DD by defaulting to end of day IST
  const dt = new Date(`${dateOrDateTime}T23:59:00+05:30`);
  return Number.isNaN(dt.getTime()) ? null : dt;
};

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
  let normalizedEnd =
    asValidDate(endDateTime) || asLegacyDateTime(date, endTime || startTime, '23:59');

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

const normalizeRequesterRole = (source = '', hostRole = '') => {
  const normalizedSource = String(source || '')
    .trim()
    .toLowerCase();
  if (normalizedSource === 'professional' || normalizedSource === 'entity_manager') {
    return normalizedSource;
  }

  const normalizedHostRole = String(hostRole || '')
    .trim()
    .toLowerCase();
  if (normalizedHostRole === 'professional' || normalizedHostRole === 'entity_manager') {
    return normalizedHostRole;
  }

  return '';
};

/**
 * Formats an event document for client consumption
 * All datetimes are stored in UTC in database
 * Frontend will handle conversion to local time for display
 * @param {Object} eventDoc - Event document (Mongoose doc or plain object)
 * @returns {Object} Formatted event object
 */
const formatEventForClient = (eventDoc, options = {}) => {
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
  event.venueName =
    venue?.name || event.venueName || event.location?.search || event.location?.city || '';
  event.venueAddress =
    fullAddress ||
    event.venueAddress ||
    event.location?.fullAddress ||
    event.location?.search ||
    '';
  if (
    host?.role === 'admin' ||
    String(host?.name || event.hostName || '').toLowerCase() === 'admin user'
  ) {
    event.hostName = 'Flagship Event';
  } else {
    event.hostName = host?.name || event.hostName || '';
  }
  event.requesterRole = normalizeRequesterRole(event.source, host?.role);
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
    requestedFields: Array.isArray(event.changeRequest?.requestedFields)
      ? event.changeRequest.requestedFields
          .map((field) => ({
            key: field?.key || '',
            label: field?.label || '',
            value: field?.value || '',
          }))
          .filter((field) => field.key && field.label && String(field.value || '').trim())
      : [],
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

  if (Array.isArray(event.coupons)) {
    event.coupons = options.includeHiddenCoupons
      ? event.coupons
      : event.coupons.filter((c) => !c.isHidden);
  }

  return event;
};

/**
 * Checks if an event has already passed
 * @param {Object} event - Event object
 * @returns {boolean} True if event has ended, false otherwise
 */
const isEventPast = (event = {}) => {
  // First try the direct endDateTime field
  let eventEnd = asValidDate(event.endDateTime);

  // If no endDateTime, normalize from legacy date/time fields
  if (!eventEnd) {
    const normalized = buildEventDateFields(event);
    eventEnd = normalized.endDateTime;
  }

  if (!eventEnd) return false;

  return eventEnd.getTime() < Date.now();
};

module.exports = {
  asValidDate,
  pad2,
  parseEndOfDayIST,
  parseDateTimeIST,
  buildEventDateFields,
  normalizeRequesterRole,
  formatEventForClient,
  isEventPast,
};
