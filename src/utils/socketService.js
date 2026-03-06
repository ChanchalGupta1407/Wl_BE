let ioInstance;

const setIoInstance = (io) => {
  ioInstance = io;
};

// ─── Generic notification emitter (unchanged) ───
const emitNotification = (userId, type, message, data = {}) => {
  if (ioInstance) {
    ioInstance.to(userId.toString()).emit('notification', { type, message, data });
  } else {
    console.warn('Socket.io instance not available. Cannot emit notification.');
  }
};

// ─── Booking event emitter (replaces old emitBookingUpdate) ───
// Emits distinct events with rich payloads to both the booking user and entity owner.
//
// @param {Object} options
// @param {string} options.action - One of: created, cancelled, extended, completed, statusChanged, reminder
// @param {Object} options.booking - The full booking object (lean/plain)
// @param {string} options.userId - The booking user's ID
// @param {string} [options.entityOwnerId] - The entity/workspace owner's ID (optional)
// @param {string} [options.entityName] - The workspace name for contextual toasts
// @param {Object} [options.extra] - Any action-specific extra data (e.g. refund info, old status)
const emitBookingEvent = ({ action, booking, userId, entityOwnerId, entityName, extra = {} }) => {
  if (!ioInstance) {
    console.warn('Socket.io instance not available. Cannot emit booking event.');
    return;
  }

  const eventName = `booking:${action}`;
  const payload = {
    action,
    booking,
    entityName: entityName || booking?.entity_id?.name || 'Workspace',
    timestamp: new Date().toISOString(),
    ...extra,
  };

  // Emit to the booking user
  if (userId) {
    ioInstance.to(userId.toString()).emit(eventName, payload);
  }

  // Also emit to the entity/workspace owner (if different from user)
  if (entityOwnerId && entityOwnerId.toString() !== userId?.toString()) {
    ioInstance.to(entityOwnerId.toString()).emit(eventName, payload);
  }
};

// ─── Legacy wrapper for backward compatibility ───
// Any code still calling emitBookingUpdate will work, but mapped to the new system.
const emitBookingUpdate = (userId, data = {}) => {
  emitBookingEvent({
    action: 'statusChanged',
    booking: data,
    userId,
    entityName: data.entityName,
  });
};

module.exports = {
  emitNotification,
  emitBookingEvent,
  emitBookingUpdate, // keep for backward compat
  setIoInstance,
};
