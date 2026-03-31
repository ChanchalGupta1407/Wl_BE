let ioInstance;
let notificationInterceptor = null;

/**
 * In multi-threaded environments, the background thread doesn't have the "io" instance.
 * It can register an interceptor here to send the notification request back to the main thread.
 */
const setNotificationInterceptor = (fn) => {
  notificationInterceptor = fn;
};

const setIoInstance = (io) => {
  ioInstance = io;
};

// ─── Generic notification emitter ───
const emitNotification = (userId, type, message, data = {}) => {
  if (notificationInterceptor) {
    // We are likely in a background thread, delegate to main thread
    return notificationInterceptor(userId, 'notification', { type, message, data });
  }

  if (ioInstance) {
    ioInstance.to(userId.toString()).emit('notification', { type, message, data });
  } else {
    console.warn('Socket.io instance not available. Cannot emit notification.');
  }
};

// ─── Booking event emitter ───
const emitBookingEvent = ({ action, booking, userId, entityOwnerId, entityName, extra = {} }) => {
  const eventName = `booking:${action}`;
  const payload = {
    action,
    booking,
    entityName: entityName || booking?.entity_id?.name || 'Workspace',
    timestamp: new Date().toISOString(),
    ...extra,
  };

  if (notificationInterceptor) {
    // Delegate to main thread for both recipients
    if (userId) notificationInterceptor(userId, eventName, payload);
    if (entityOwnerId && entityOwnerId.toString() !== userId?.toString()) {
      notificationInterceptor(entityOwnerId, eventName, payload);
    }
    return;
  }

  if (!ioInstance) {
    console.warn('Socket.io instance not available. Cannot emit booking event.');
    return;
  }

  if (userId) {
    ioInstance.to(userId.toString()).emit(eventName, payload);
  }
  if (entityOwnerId && entityOwnerId.toString() !== userId?.toString()) {
    ioInstance.to(entityOwnerId.toString()).emit(eventName, payload);
  }
};

const emitBookingUpdate = (userId, data = {}) => {
  emitBookingEvent({
    action: 'statusChanged',
    booking: data,
    userId,
    entityName: data.entityName,
  });
};

// ─── Community: venue presence update ───
const emitPresenceUpdate = (entityId, presenceData) => {
  const room = `community:venue:${entityId}`;
  if (notificationInterceptor) {
    return notificationInterceptor(room, 'community:presenceUpdate', presenceData);
  }
  if (ioInstance) {
    ioInstance.to(room).emit('community:presenceUpdate', presenceData);
  }
};

// ─── Community: connection event (request/accept) ───
const emitConnectionEvent = (userId, eventType, data = {}) => {
  if (notificationInterceptor) {
    return notificationInterceptor(userId, `community:${eventType}`, data);
  }
  if (ioInstance) {
    ioInstance.to(userId.toString()).emit(`community:${eventType}`, data);
  }
};

module.exports = {
  emitNotification,
  emitBookingEvent,
  emitBookingUpdate,
  emitPresenceUpdate,
  emitConnectionEvent,
  setIoInstance,
  setNotificationInterceptor,
};
