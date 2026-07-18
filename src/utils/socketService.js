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

/**
 * Checks if a user has at least one active socket connection.
 * Note: In multi-threaded mode, this only works reliably if called from the main thread.
 */
const isUserActive = async (userId) => {
  if (notificationInterceptor) {
    // We cannot easily check socket status from a background thread without IPC.
    // For now, assume not active to be safe, or we could implement a status-cache.
    return false;
  }

  if (!ioInstance) return false;

  const sockets = await ioInstance.in(userId.toString()).fetchSockets();
  return sockets.length > 0;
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
    booking, // Will be deep-cloned below
    entityName: entityName || booking?.entity_id?.name || 'Workspace',
    timestamp: new Date().toISOString(),
    ...extra,
  };

  if (notificationInterceptor) {
    // Deep clone the payload to completely eliminate DataCloneError across thread IPC boundaries
    // (Mongoose .toObject doesn't always cleanly strip populated nested objects)
    const safePayload = JSON.parse(JSON.stringify(payload));

    // Delegate to main thread for both recipients
    if (userId) notificationInterceptor(userId, eventName, safePayload);
    if (entityOwnerId && entityOwnerId.toString() !== userId?.toString()) {
      notificationInterceptor(entityOwnerId, eventName, safePayload);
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
  getIoInstance: () => ioInstance,
  setNotificationInterceptor,
};
