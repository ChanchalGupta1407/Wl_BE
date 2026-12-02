const fs = require('fs');
const dotenv = require('dotenv');

const renderEnvPath = '/etc/secrets/.env';
if (fs.existsSync(renderEnvPath)) {
  dotenv.config({ path: renderEnvPath });
} else {
  dotenv.config();
}
const { Worker } = require('worker_threads');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

console.log('--- SERVER STARTING ---');
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('ROLE:', process.env.ROLE || 'consolidated');
console.log('PORT:', process.env.PORT);

// Main Thread: Express, Database, Socket.io
const connectDB = require('./src/database/db');
const messageController = require('./src/controllers/messageController');
const { setIoInstance } = require('./src/utils/socketService');
const { initializeChangeStreams, closeChangeStreams } = require('./src/services/changeStreams');
const socketAuth = require('./src/middlewares/socketAuth');
const app = require('./src/app');

// 1. Connect Main Database (for API)
connectDB();

// 2. Setup HTTP & Socket.io (Main Thread)
const extraCorsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const whitelist = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://frontend.workleisure.in',
  'https://www.workleisure.in',
  'https://workleisure.in',
  'https://dev.workleisure.in',
  'https://stage.workleisure.in',
  'https://www.dev.workleisure.in',
  'https://www.stage.workleisure.in',
  ...extraCorsOrigins,
];

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: whitelist,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 20000,
  pingTimeout: 15000,
});

setIoInstance(io);

// Initialize Change Streams now that DB is connected and io is ready (Audit Fix Phase 4)
initializeChangeStreams(io);

io.use(socketAuth);

io.on('connection', (socket) => {
  socket.join(socket.user.user_id.toString());
  socket.on('sendMessage', (data) => messageController.sendMessage(socket, data));
  socket.on('joinConversation', (conversationId) =>
    messageController.joinConversation(socket, conversationId),
  );
  socket.on('getConversationHistory', (conversationId) =>
    messageController.getConversationHistory(socket, conversationId),
  );
  socket.on('getUserConversations', () => messageController.getUserConversations(socket));
  socket.on('typing', (data) => messageController.handleTyping(socket, data));
  socket.on('markMessagesAsRead', (conversationId) =>
    messageController.markMessagesAsRead(socket, conversationId),
  );

  // Community & Room Handlers
  socket.on('joinRoom', (room) => {
    socket.join(room);
    console.log(`[SOCKET] User ${socket.user.user_id} joined room: ${room}`);
  });
  socket.on('leaveRoom', (room) => {
    socket.leave(room);
    console.log(`[SOCKET] User ${socket.user.user_id} left room: ${room}`);
  });
});

// --- EXECUTION STRATEGY ---

const startAPI = () => {
  httpServer.listen(process.env.PORT, () => {
    console.log(`[API] Main thread running on port ${process.env.PORT}`);
  });
};

const startBackgroundWorker = () => {
  console.log('[MAIN] Spawning background task worker thread...');
  const backgroundWorker = new Worker(path.join(__dirname, 'backgroundWorker.js'));
  const {
    invalidateEntityCache,
    invalidateDashboardCache,
    invalidateEventCache,
    invalidatePromoCache,
  } = require('./src/utils/cache');

  // Listen for notification requests from the background thread
  backgroundWorker.on('message', (msg) => {
    if (msg.type === 'EMIT_SOCKET_NOTIFICATION') {
      const { userId, event, data } = msg.payload;
      if (io) {
        io.to(userId.toString()).emit(event, data);
      }
    } else if (msg.type === 'INVALIDATE_CACHE') {
      const { cacheType, id, entityId } = msg.payload;
      switch (cacheType) {
        case 'entity':
          invalidateEntityCache(id);
          break;
        case 'dashboard':
          invalidateDashboardCache(id);
          break;
        case 'event':
          invalidateEventCache();
          break;
        case 'promo':
          invalidatePromoCache(id, entityId);
          break;
        default:
          console.warn(`[MAIN] Received unknown cache invalidation type: ${cacheType}`);
      }
    }
  });

  backgroundWorker.on('error', (err) => {
    console.error('[THREAD: BACKGROUND] CRASHED:', err);
  });

  backgroundWorker.on('exit', (code) => {
    if (code !== 0) console.error(`[THREAD: BACKGROUND] Stopped with exit code ${code}`);
  });
};

// Apply Role-based Logic
const role = process.env.ROLE;

if (role === 'worker') {
  // Pure Worker Mode (Old Architecture Legacy)
  console.log('[MAIN] Running in PURE WORKER mode.');
  require('./backgroundWorker.js');
} else if (role === 'api') {
  // Pure API Mode (Old Architecture Legacy)
  console.log('[MAIN] Running in PURE API mode.');
  startAPI();
} else {
  // Consolidated Mode (NEW Default for t3a.medium)
  console.log('[MAIN] Running in CONSOLIDATED mode (API + Background Worker).');
  startAPI();
  startBackgroundWorker();
}

// --- GRACEFUL SHUTDOWN ---
const gracefulShutdown = async (signal) => {
  console.log(`\n[MAIN] Received ${signal}, starting graceful shutdown...`);
  try {
    await closeChangeStreams();
    console.log('[MAIN] Graceful shutdown complete. Exiting process.');
    process.exit(0);
  } catch (err) {
    console.error('[MAIN] Error during graceful shutdown:', err);
    process.exit(1);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
