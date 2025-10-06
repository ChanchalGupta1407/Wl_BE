require('dotenv').config();

const cors = require('cors');
const express = require('express');
const connectDB = require('./src/database/db');
const cookieParser = require('cookie-parser');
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
const employeeRoutes = require('./src/routes/employee');
const webhookRoutes = require('./src/routes/webhook');
const dashboardRoutes = require('./src/routes/dashboard');

const paymentRoutes = require('./src/routes/payment');
const bookingRoutes = require('./src/routes/booking');
const uploadRoutes = require('./src/routes/upload');
const uploadDoc = require('./src/utils/uploadDocument');
const menuRoutes = require('./src/routes/menu');
const masterDataRoutes = require('./src/routes/masterdata');
const referralRoutes = require('./src/routes/referral');
const userNotificationsRoutes = require('./src/routes/usernotification');
const triggerTimeRoutes = require('./src/routes/todayTimer');
const visitorRoutes = require('./src/routes/visitor');
const adminAuditRoutes = require('./src/routes/adminAuditRoutes'); // Import admin audit routes
const { auth } = require('./src/middlewares/auth');
const errorHandler = require('./src/middlewares/errorHandler'); // Import the error handler
const admin = require('firebase-admin');

const app = express();
app.use(cookieParser());

const whitelist = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://frontend.workleisure.in',
  'https://www.workleisure.in',
  'https://workleisure.in',
];
const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || whitelist.includes(origin)) {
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
app.options('*', cors(corsOptions)); //for preflight request
app.use(express.json());

connectDB();
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      type: process.env.FIREBASE_TYPE,
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: process.env.FIREBASE_AUTH_URI,
      token_uri: process.env.FIREBASE_TOKEN_URI,
      auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_X509_CERT_URL,
      client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL,
    }),
  });
}

app.use('/api', commonRoutes);
app.use('/api/webhooks', webhookRoutes);

app.use(auth);
app.use('/api/admin', adminAuditRoutes); // Mount admin audit routes
app.use('/api', authRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api', planRoutes);
app.use('/api', feedbackRoutes);
app.use('/api', tableRoutes);
app.use('/api', entityRoutes);
app.use('/api/user', userRoutes);
app.use('/api', dashboardRoutes);

app.use('/api', paymentRoutes);
app.use('/api', uploadDoc);
app.use('/api', uploadRoutes);
app.use('/api', creditRoutes);
app.use('/api', triggerTimeRoutes);
app.use('/api', menuRoutes);
app.use('/api', masterDataRoutes);
app.use('/api', referralRoutes);
app.use('/api', userNotificationsRoutes);
app.use('/api', visitorRoutes);

app.use('/api', bookingRoutes);

// Global Error Handling Middleware
app.use(errorHandler);

app.get('/', function (req, res) {
  res.send('Entity Portal Backend is Up-n-Running !!!');
});

app.listen(process.env.PORT, () => {
  console.log(`Server listening on ${process.env.PORT}`);
});
