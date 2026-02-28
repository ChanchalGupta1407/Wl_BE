require('dotenv').config();

// Core Node.js and Express.js imports
const cors = require('cors');
const express = require('express');
const fileUpload = require('express-fileupload');
const cookieParser = require('cookie-parser');
const http = require('http'); // For creating HTTP server for Socket.io
const { Server } = require('socket.io'); // Socket.io server
const helmet = require('helmet');
// const rateLimit = require('express-rate-limit');
const basicAuth = require('express-basic-auth');

// Database connection utility
const connectDB = require('./src/database/db');

// Middleware imports
const { auth } = require('./src/middlewares/auth'); // Authentication middleware for HTTP routes
const errorHandler = require('./src/middlewares/errorHandler'); // Global error handling middleware
const socketAuth = require('./src/middlewares/socketAuth'); // Authentication middleware for Socket.io

// Firebase Admin SDK for authentication and other services
const admin = require('firebase-admin');

// Route imports
const subscriptionRoutes = require('./src/routes/subscription');
const planRoutes = require('./src/routes/plan');
const feedbackRoutes = require('./src/routes/feedback');
const tableRoutes = require('./src/routes/tables');
const commonRoutes = require('./src/routes/common');
const authRoutes = require('./src/routes/auth');
const entityRoutes = require('./src/routes/entity');
const userRoutes = require('./src/routes/user');
const creditRoutes = require('./src/routes/creditpoint');
const organisationRoutes = require('./src/routes/organisation');
const webhookRoutes = require('./src/routes/webhook');
const dashboardRoutes = require('./src/routes/dashboard');
const conversationRoutes = require('./src/routes/conversation');
const paymentRoutes = require('./src/routes/payment');
const bookingRoutes = require('./src/routes/booking');
const walletRoutes = require('./src/routes/walletRoutes');
const trackRoutes = require('./src/routes/common');

const menuRoutes = require('./src/routes/menu');
const masterDataRoutes = require('./src/routes/masterdata');
const promoCodeRoutes = require('./src/routes/promoCodes');
const referralRoutes = require('./src/routes/referral');
const notificationPreferencesRoutes = require('./src/routes/notificationPreferences');
const triggerTimeRoutes = require('./src/routes/todayTimer');
const visitorRoutes = require('./src/routes/visitor');
const adminRoutes = require('./src/routes/admin');
const supportTicketRoutes = require('./src/routes/supportTicket');
const cronRoutes = require('./src/routes/cron');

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
const uploadDoc = require('./src/utils/uploadDocument'); // Utility for document uploads
const { setIoInstance } = require('./src/utils/socketService'); // Utility to manage Socket.io instance globally
const swaggerUi = require('swagger-ui-express');
const SwaggerUIBundle = require('swagger-ui-dist').SwaggerUIBundle;
const SwaggerUIStandalonePreset = require('swagger-ui-dist').SwaggerUIStandalonePreset;
const RequestSnippets = require('swagger-ui-dist/swagger-ui-bundle').RequestSnippets;
const swaggerSpec = require('./src/config/swagger');
// const { setupNotificationWorker } = require('./src/utils/queue'); // Commented out: BullMQ worker is no longer used
const app = express();
app.use(cookieParser());

// CORS configuration for allowing specific origins to access the API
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
const corsOptions = {
  origin: function (origin, callback) {
    // Allow whitelist, no origin (postman/mobile), and local network IPs ONLY if in development
    if (
      !origin ||
      whitelist.includes(origin) ||
      (process.env.NODE_ENV === 'development' && origin.startsWith('http://192.168.'))
    ) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'refresh-token'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions)); // Handle preflight requests for all routes
app.use(express.json()); // Enable Express to parse JSON formatted request bodies
app.use(fileUpload()); // Enable express-fileupload middleware for handling file uploads

// Apply security headers
app.use(helmet());

// Apply rate limiting to all requests
// const limiter = rateLimit({
//   windowMs: 15 * 60 * 1000, // 15 minutes
//   max: 100, // Limit each IP to 100 requests per windowMs
//   standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
//   legacyHeaders: false, // Disable the `X-RateLimit-*` headers
// });
// app.use(limiter);

// Connect to MongoDB database
connectDB();

// Initialize Firebase Admin SDK if not already initialized
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      type: process.env.FIREBASE_TYPE,
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\n/g, '\n'),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: process.env.FIREBASE_AUTH_URI,
      token_uri: process.env.FIREBASE_TOKEN_URI,
      auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL,
      client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL,
    }),
  });
}

// Define API routes
app.use('/api', commonRoutes);
app.use('/api/webhooks', webhookRoutes);

// Secure the Swagger UI with basic authentication
app.use(
  '/api-docs',
  basicAuth({
    users: { [process.env.SWAGGER_USER]: process.env.SWAGGER_PASSWORD },
    challenge: true,
  }),
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    swaggerOptions: {
      // Enable the "Authorize" button and allow users to input a bearer token
      authAction: {
        bearerAuth: {
          name: 'bearerAuth',
          schema: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
          value: 'Bearer <YOUR_JWT_TOKEN>', // Placeholder for user to enter token
        },
      },

      // Customize the UI appearance
      docExpansion: 'list', // Available options: 'list', 'full', 'none'
      displayRequestDuration: true, // Show request duration in the UI
      defaultModelsExpandDepth: 1, // Expand depth of models in the UI by default
      showExtensions: true, // Show extensions in the UI
      showCommonExtensions: true, // Show common extensions in the UI
      // maxDisplayedTags: 5, // Maximum number of tags to display in the UI
      defaultModelExpandDepth: 1, // Expand depth of models in the UI by default

      requestSnippetsEnabled: true,
      plugins: [
        // SwaggerUIBundle.plugins.DownloadUrl,
        // SwaggerUIBundle.plugins.DynamicOAuth2RedirectUrl,
        SwaggerUIBundle.plugins.SpecFilter,
        SwaggerUIBundle.plugins.TryItOut,
        SwaggerUIBundle.plugins.Topbar,
        SwaggerUIBundle.plugins.Sidebar,
        SwaggerUIBundle.plugins.HighlightCode,
        SwaggerUIBundle.plugins.Presentation,
        SwaggerUIBundle.plugins.Url,
        SwaggerUIBundle.plugins.SwaggerJsClient,
        SwaggerUIBundle.plugins.Yaml2Json,
        RequestSnippets,
        // SwaggerUIBundle.plugins.Configs,
        SwaggerUIBundle.plugins.Search,
        SwaggerUIBundle.plugins.A11y,


        // SwaggerUIBundle.plugins.DownloadUrl,
        // SwaggerUIStandalonePreset
      ],
      layout: "StandaloneLayout",
      syntaxHighlight: {
        activate: true,
        theme: "xcode"
      }
    },
  }),
);

// Apply authentication middleware to routes that require it
app.use('/api', trackRoutes);
app.use(auth);
app.use('/api/admin', adminRoutes);
app.use('/api', authRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api', planRoutes);
app.use('/api', promoCodeRoutes);
app.use('/api', feedbackRoutes);
app.use('/api', tableRoutes);
app.use('/api', entityRoutes);
app.use('/api/user', userRoutes);
app.use('/api', notificationPreferencesRoutes);
app.use('/api', dashboardRoutes);
app.use('/api', paymentRoutes);
app.use('/api', uploadDoc);
app.use('/api', creditRoutes);
app.use('/api', triggerTimeRoutes);
app.use('/api', menuRoutes);
app.use('/api', masterDataRoutes);
app.use('/api/referral', referralRoutes);
app.use('/api/organisations', organisationRoutes);
app.use('/api', visitorRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api', bookingRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api', supportTicketRoutes);
app.use('/api/cron', cronRoutes);


// Global Error Handling Middleware: Catches errors from all routes and middlewares
app.use(errorHandler);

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

// Initialize the BullMQ worker for processing notifications
// Commented out: BullMQ worker initialization is no longer needed
// setupNotificationWorker();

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
