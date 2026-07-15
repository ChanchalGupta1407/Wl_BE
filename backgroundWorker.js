/**
 * backgroundWorker.js
 * This file runs in a separate Worker Thread to handle all non-API tasks.
 */
const { parentPort } = require('worker_threads');
const connectDB = require('./src/database/db');
const { startNotificationWorker } = require('./src/workers/notificationWorker');
const { initAgenda } = require('./src/agenda/agendaManager');
const { setNotificationInterceptor } = require('./src/utils/socketService');

// 1. Connect to Database inside the worker thread
connectDB()
  .then(() => {
    console.log('[THREAD: BACKGROUND] Database connected');

    // INTERCEPT SOCKET NOTIFICATIONS:
    // Since this thread doesn't have the "io" instance, it must ask the main thread to emit.
    setNotificationInterceptor((userId, event, data) => {
      parentPort.postMessage({
        type: 'EMIT_SOCKET_NOTIFICATION',
        payload: { userId, event, data },
      });
    });

    // 2. Start SQS Notification Worker (stage/prod only)
    // Dev/local/test environments always use direct notifications — no SQS polling.
    const useDirectNotifications =
      process.env.NODE_ENV === 'development' ||
      process.env.NODE_ENV === 'test' ||
      !process.env.NODE_ENV ||
      process.env.USE_DIRECT_NOTIFICATIONS === 'true';

    if (!useDirectNotifications) {
      console.log(
        `[THREAD: BACKGROUND] Starting SQS Notification Worker (${process.env.NODE_ENV})...`,
      );
      startNotificationWorker();
    } else {
      console.log(
        `[THREAD: BACKGROUND] Direct Notifications mode (${process.env.NODE_ENV || 'development'}) — SQS Worker skipped`,
      );
    }

    // 3. Initialize Centralized Agenda Job System
    console.log('[THREAD: BACKGROUND] Initializing Agenda Jobs...');
    initAgenda().catch((err) => {
      console.error('[THREAD: BACKGROUND] Failed to initialize Agenda:', err);
    });

    console.log('[THREAD: BACKGROUND] All background tasks initialized.');
  })
  .catch((err) => {
    console.error('[THREAD: BACKGROUND] Failed to initialize:', err);
    process.exit(1);
  });
