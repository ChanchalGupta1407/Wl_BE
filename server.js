require('dotenv').config();
const cors = require("cors");
const express = require('express');
const connectDB = require('./src/database/db');
const cookieParser = require('cookie-parser');
const reservationRoutes = require("./src/routes/reservation");
const auditRoutes = require("./src/routes/audit");
const subscriptionRoutes = require("./src/routes/subscription");
const feedbackRoutes = require("./src/routes/feedback");
const notificationRoutes = require("./src/routes/notification");
const tableRoutes = require("./src/routes/tables");
const authRoutes = require("./src/routes/auth");
const amenityRoutes = require("./src/routes/amenities");
const spacetypeRoutes = require("./src/routes/space-type");
const restaurantRoutes = require("./src/routes/restaurant");
const customerRoutes = require("./src/routes/customer");
const UserRoutes = require("./src/routes/user");
const DashboardRoutes = require("./src/routes/dashboard");
const walletRoutes = require("./src/routes/wallet");
const paymentRoutes = require("./src/routes/payment");
const bookingRoutes = require("./src/routes/bookingRoutes");

const app = express();
app.use(cookieParser());

const whitelist = [
    'http://localhost:3000', 
    'https://restaurant-be.workleisure.in/',
    'http://localhost:5173',
    'https://frontend.workleisure.in/',
    'https://workleisure.in'
];

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (whitelist.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true, // Allow credentials (cookies/auth headers)
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
};

app.use(cors(corsOptions));
app.use(express.json());

connectDB();

app.use("/api", reservationRoutes);
app.use("/api", auditRoutes);
app.use("/api", subscriptionRoutes);
app.use("/api", feedbackRoutes);
// app.use("/api", notificationRoutes);
app.use("/api", tableRoutes);
app.use("/api", authRoutes);
app.use("/api", amenityRoutes);
app.use("/api", spacetypeRoutes);
app.use("/api", restaurantRoutes);
app.use("/api", customerRoutes);
app.use("/api", UserRoutes);
app.use("/api", DashboardRoutes);
app.use("/api", walletRoutes);
app.use("/api", paymentRoutes);
app.use("/api/bookings", bookingRoutes);

app.get('/', function(req, res){
    res.send("Restaurant Portal Backend is Up-n-Running !!!");
});

app.listen(process.env.PORT, () => {
    console.log(`Server listening on ${process.env.PORT}`);
});