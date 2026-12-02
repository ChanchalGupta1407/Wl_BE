// Core Node.js and Express.js imports
const cors = require('cors');
const express = require('express');
const fileUpload = require('express-fileupload');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const basicAuth = require('express-basic-auth');

// Middleware imports
const { auth } = require('./middlewares/auth'); // Authentication middleware for HTTP routes
const errorHandler = require('./middlewares/errorHandler'); // Global error handling middleware

// Firebase Admin SDK for authentication and other services
const admin = require('firebase-admin');

// Bootstrap Event System (Pub/Sub)
require('./events');

// Route imports
const subscriptionRoutes = require('./routes/subscription');
const planRoutes = require('./routes/plan');
const feedbackRoutes = require('./routes/feedback');
const tableRoutes = require('./routes/tables');
const commonRoutes = require('./routes/common');
const authRoutes = require('./routes/auth');
const entityRoutes = require('./routes/entity');
const userRoutes = require('./routes/user');
const creditRoutes = require('./routes/creditpoint');
const organisationRoutes = require('./routes/organisation');
const webhookRoutes = require('./routes/webhook');
const dashboardRoutes = require('./routes/dashboard');
const conversationRoutes = require('./routes/conversation');
const paymentRoutes = require('./routes/payment');
const bookingRoutes = require('./routes/booking');
const walletRoutes = require('./routes/walletRoutes');

const foodOrderRoutes = require('./routes/foodOrder');

const menuRoutes = require('./routes/menu');
const masterDataRoutes = require('./routes/masterdata');
const promoCodeRoutes = require('./routes/promoCodes');
const referralRoutes = require('./routes/referral');
const notificationPreferencesRoutes = require('./routes/notificationPreferences');
const triggerTimeRoutes = require('./routes/todayTimer');
const visitorRoutes = require('./routes/visitor');
const adminRoutes = require('./routes/admin');
const adminEventsRoutes = require('./routes/adminEvents');
const supportTicketRoutes = require('./routes/supportTicket');
const agendaRoutes = require('./routes/agenda');
const docsRoutes = require('./routes/docs');
const devToolsRoutes = require('./routes/devTools'); // Import dev tools routes
const communityRoutes = require('./routes/community');
const eventRoutes = require('./routes/event');
const shiftTemplateRoutes = require('./routes/shiftTemplate');
const frontendMetricsRoutes = require('./routes/frontendMetrics');
const serviceLocationRoutes = require('./routes/serviceLocation');

// Utility imports
const uploadDoc = require('./utils/uploadDocument'); // Utility for document uploads
const swaggerUi = require('swagger-ui-express');
const SwaggerUIBundle = require('swagger-ui-dist').SwaggerUIBundle;
const SwaggerUIStandalonePreset = require('swagger-ui-dist').SwaggerUIStandalonePreset;
const RequestSnippets = require('swagger-ui-dist/swagger-ui-bundle').RequestSnippets;
let swaggerSpec;
try {
  // Use the combined output if the generate script has run
  swaggerSpec = require('./config/swagger-output.json');
} catch (err) {
  console.warn('[Swagger] swagger-output.json not found. Falling back to base config.');
  swaggerSpec = require('./config/swagger');
}

const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());

// CORS configuration for allowing specific origins to access the API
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
const corsOptions = {
  origin: function (origin, callback) {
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
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'refresh-token'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());
app.use(fileUpload({
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB global cap; per-type limits enforced in controllers
  abortOnLimit: true,
  responseOnLimit: JSON.stringify({ success: false, message: 'File is too large. Maximum upload size is 10 MB.' }),
}));

// Apply security headers
app.use(helmet());

// Global rate limiting to prevent abuse
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100000, // Increased from 200 to 1000 for better usability and NAT support
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
  skip: (req) => process.env.NODE_ENV !== 'production', // Bypass in dev/test for stress testing
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes',
  },
});
app.use(limiter);

// Initialize Firebase Admin SDK if not already initialized
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      type: process.env.FIREBASE_TYPE,
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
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

// Public menu routes (no auth required)
const menuPublicRoutes = require('./routes/menuPublic');
app.use('/api', menuPublicRoutes);

// SECURITY: Strictly disable docs in production. Enforce auth in all other envs.
if (process.env.NODE_ENV === 'production') {
  console.log('[API] Docs & Swagger UI are DISABLED in production');
} else if (process.env.SWAGGER_USER && process.env.SWAGGER_PASSWORD) {
  // Auth-protected docs and swagger in non-production
  const docsAuth = basicAuth({
    users: { [process.env.SWAGGER_USER]: process.env.SWAGGER_PASSWORD },
    challenge: true,
  });

  app.use(
    '/api-docs',
    docsAuth,
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      swaggerOptions: {
        authAction: {
          bearerAuth: {
            name: 'bearerAuth',
            schema: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
            value: 'Bearer <YOUR_JWT_TOKEN>',
          },
        },
        docExpansion: 'list',
        displayRequestDuration: true,
        defaultModelsExpandDepth: 1,
        showExtensions: true,
        showCommonExtensions: true,
        defaultModelExpandDepth: 1,
        requestSnippetsEnabled: true,
        plugins: [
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
          SwaggerUIBundle.plugins.Search,
          SwaggerUIBundle.plugins.A11y,
        ],
        layout: 'StandaloneLayout',
        syntaxHighlight: { activate: true, theme: 'xcode' },
      },
    }),
  );

  // Secure the Documentation Hub with the same basic authentication
  app.use('/docs', docsAuth, docsRoutes);
} else {
  console.warn('[API] ⚠️ SWAGGER_USER/SWAGGER_PASSWORD not set — Docs routes are DISABLED');
}

// Only mount dev tools routes in non-production environments and if explicitly allowed
// Must be mounted BEFORE auth middleware so the frontend check can execute without a token
const isDevToolsAllowed =
  process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_TOOLS !== 'false';
if (isDevToolsAllowed) {
  console.log('[API] Dev Tools are ENABLED (Gated by Whitelist)');
  app.use('/api/dev-tools', devToolsRoutes);
} else {
  console.log('[API] Dev Tools are DISABLED');
}

// Apply authentication middleware to routes that require it

// Public health check endpoint for Render
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api', eventRoutes); // Public event routes MUST come before auth middleware
app.use('/api/service-locations', serviceLocationRoutes); // Mount service locations before auth middleware because it has a public route
app.use('/api/metrics', frontendMetricsRoutes); // Public metrics routes (uses optionalAuth internally)
app.use('/api/payment', paymentRoutes); // Razorpay callback needs to be public, auth is applied per-route
app.use(auth);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', adminEventsRoutes);
app.use('/api', authRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api', planRoutes);
app.use('/api/promo-codes', promoCodeRoutes);
app.use('/api', feedbackRoutes);
app.use('/api', tableRoutes);
app.use('/api', entityRoutes);
app.use('/api/user', userRoutes);
app.use('/api', notificationPreferencesRoutes);
app.use('/api', dashboardRoutes);
app.use('/api', uploadDoc);
app.use('/api/creditpoint', creditRoutes);
app.use('/api', triggerTimeRoutes);
app.use('/api', menuRoutes);
app.use('/api', masterDataRoutes);
app.use('/api/referral', referralRoutes);
app.use('/api/organisations', organisationRoutes);
app.use('/api', visitorRoutes);
app.use('/api', foodOrderRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api', bookingRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api', supportTicketRoutes);
app.use('/api/agenda', agendaRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/shift-templates', shiftTemplateRoutes);

// Global Error Handling Middleware: Catches errors from all routes and middlewares
app.use(errorHandler);

module.exports = app;
