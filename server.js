require('dotenv').config();
const Razorpay = require('razorpay');
const cors = require("cors");
const express = require('express');
const connectDB = require('./src/database/db');
const cookieParser = require('cookie-parser');
const auditRoutes = require("./src/routes/audit");
const subscriptionRoutes = require("./src/routes/subscription");
const feedbackRoutes = require("./src/routes/feedback");
const tableRoutes = require("./src/routes/tables");
const commonRoutes = require("./src/routes/common");
const authRoutes = require("./src/routes/auth");
const amenityRoutes = require("./src/routes/amenities");
const spacetypeRoutes = require("./src/routes/space-type");
const entityRoutes = require("./src/routes/entity");
const customerRoutes = require("./src/routes/customer");
const userRoutes = require("./src/routes/user");
const creditRoutes = require("./src/routes/creditpoint");
const organisationRoutes = require("./src/routes/organisation")
const dashboardRoutes = require("./src/routes/dashboard");
const walletRoutes = require("./src/routes/wallet");
const paymentRoutes = require("./src/routes/payment");
const bookingRoutes = require("./src/routes/booking");
const employeeRoutes = require("./src/routes/employee");
const uploadRoutes = require("./src/routes/upload");
const filterRoutes = require("./src/routes/filter");
const uploadDoc = require("./src/utils/uploadDocument");
const recommendedRoutes = require("./src/routes/Recommended");
const keyHighlightRoutes = require('./src/routes/keyhighlights');
const userNotificationsRoutes = require("./src/routes/usernotification");
const triggerTimeRoutes = require("./src/routes/todayTimer");
const auth = require("./src/middlewares/auth");
const admin = require("firebase-admin");
const { verifyEmail } = require('./src/controllers/auth');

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



const razorpay = new Razorpay({
  key_id: process.env.NODE_ENV === 'production' ? process.env.RAZORPAY_LIVE_KEY_ID : process.env.RAZORPAY_TEST_KEY_ID,
  key_secret: process.env.NODE_ENV === 'production' ? process.env.RAZORPAY_LIVE_KEY_SECRET : process.env.RAZORPAY_TEST_KEY_SECRET
});

app.use(cors(corsOptions));
app.options('*', cors(corsOptions)) //for preflight request 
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

app.use("/api", commonRoutes);

app.use(auth);
app.use("/api", authRoutes);
app.use("/api", auditRoutes);
app.use("/api", subscriptionRoutes);
app.use("/api", feedbackRoutes);
app.use("/api", tableRoutes);
app.use("/api", amenityRoutes);
app.use("/api", spacetypeRoutes);
app.use("/api", entityRoutes);
app.use("/api", customerRoutes);
app.use("/api", userRoutes);
app.use("/api", dashboardRoutes);
app.use("/api", walletRoutes);
app.use("/api", paymentRoutes);
app.use('/api', recommendedRoutes);
app.use("/api", uploadDoc);
app.use("/api", uploadRoutes);
app.use("/api", creditRoutes);
app.use("/api", triggerTimeRoutes);
app.use("/api", bookingRoutes);
app.use("/api", organisationRoutes);
app.use("/api", employeeRoutes);
app.use("/api", keyHighlightRoutes); 
app.use("/api", userNotificationsRoutes);



app.use('/api', filterRoutes);
app.get('/', function(req, res){
    res.send("Entity Portal Backend is Up-n-Running !!!");
});

app.listen(process.env.PORT, () => {
    console.log(`Server listening on ${process.env.PORT}`);
});
