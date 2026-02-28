require('dotenv').config();

const http = require('http'); // For creating HTTP server for Socket.io
const { Server } = require('socket.io'); // Socket.io server

// Database connection utility
const connectDB = require('./src/database/db');

// Controller imports
const messageController = require('./src/controllers/messageController'); // Controller for handling Socket.io messages
const { startNotificationWorker } = require('./src/workers/notificationWorker'); // Import the worker
const { scheduleCreditExpiryCheck } = require('./src/cron/creditExpiryCron'); // Import Cron Job
const { scheduleBookingCompletion } = require('./src/cron/bookingCompletionCron'); // Import Booking Completion Cron
const { scheduleSubscriptionExpiryCheck } = require('./src/cron/subscriptionExpiryCron'); // Import Subscription Expiry Cron
const { scheduleBookingReminder } = require('./src/cron/bookingReminderCron'); // Import Booking Reminder Cron
const { schedulePaymentRecovery } = require('./src/cron/paymentRecoveryCron'); // Import Payment Recovery Cron
const { scheduleSubscriptionRecovery } = require('./src/cron/subscriptionRecoveryCron'); // Import Subscription Recovery Cron
const { scheduleWalletTransactionExpiry } = require('./src/cron/walletTransactionExpiryCron'); // Import Wallet Transaction Recovery Cron

// Utility imports
const { setIoInstance } = require('./src/utils/socketService'); // Utility to manage Socket.io instance globally
const socketAuth = require('./src/middlewares/socketAuth'); // Authentication middleware for Socket.io

// Import the configured Express app
const app = require('./src/app');

// Connect to MongoDB database
connectDB();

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
];

// Create HTTP server and integrate Socket.io
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: whitelist, // Use the same whitelist as CORS for HTTP requests
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 20000, // Send a ping every 20 seconds
  pingTimeout: 15000, // Disconnect if no pong received within 15 seconds
});

// Make the Socket.io instance accessible globally
setIoInstance(io);

// Apply socket authentication middleware to all incoming Socket.io connections
io.use(socketAuth);

// Handle Socket.io connections and events
io.on('connection', (socket) => {
  // Join a room specific to the user's ID for direct messaging and user-specific notifications
  socket.join(socket.user.user_id.toString());

  // Define Socket.io event listeners and delegate to messageController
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

  // Handle socket disconnection
  socket.on('disconnect', () => {
    // Logic for when a user disconnects, e.g., removing them from rooms
  });
});

// Start the HTTP server to listen for incoming requests
httpServer.listen(process.env.PORT, () => {
  console.log(`Server running on port ${process.env.PORT}`); // Log server start for confirmation
});

// Start the notification worker (only when NOT using direct notifications)
// In local dev with USE_DIRECT_NOTIFICATIONS=true, notifications are sent directly without SQS
if (process.env.USE_DIRECT_NOTIFICATIONS !== 'true') {
  startNotificationWorker();
  console.log('SQS Notification Worker started');
} else {
  console.log('[LOCAL MODE] SQS Worker disabled - using direct notifications');
}

// Start Scheduled Jobs
scheduleCreditExpiryCheck();
scheduleBookingCompletion();
scheduleSubscriptionExpiryCheck();
scheduleBookingReminder();
schedulePaymentRecovery();
scheduleSubscriptionRecovery();
scheduleWalletTransactionExpiry();
