let ioInstance;

const setIoInstance = (io) => {
  ioInstance = io;
};

const emitNotification = (userId, type, message, data = {}) => {
  if (ioInstance) {
    ioInstance.to(userId.toString()).emit('notification', { type, message, data });
  } else {
    console.warn('Socket.io instance not available. Cannot emit notification.');
  }
};

module.exports = {
  emitNotification,
  setIoInstance,
};
