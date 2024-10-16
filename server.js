require('dotenv').config();
const cors = require("cors")

const express = require('express');
const connectDB = require('./src/database/db');
const reservationRoutes = require("./src/routes/reservation");
const auditRoutes = require("./src/routes/audit");
const subscriptionRoutes = require("./src/routes/subscription");
const feedbackRoutes = require("./src/routes/feedback");
const notificationRoutes = require("./src/routes/notification");
const tableRoutes = require("./src/routes/tables");
const authRoutes = require("./src/routes/auth");
const amenityRoutes = require("./src/routes/amenities");
const spacetypeRoutes = require("./src/routes/space-type");
const restaurantRoutes = require("./src/routes/restaurantRoutes");
const customerRoutes = require("./src/routes/customerRourtes");

const app = express();

app.use(cors());

app.use(express.json());


connectDB();

app.use("/api", reservationRoutes);
app.use("/api", auditRoutes);
app.use("/api", subscriptionRoutes);
app.use("/api", feedbackRoutes);
app.use("/api", notificationRoutes);
app.use("/api", tableRoutes);
app.use("/api", authRoutes);
app.use("/api", amenityRoutes);
app.use("/api", spacetypeRoutes);
app.use("/api", restaurantRoutes);
app.use("/api", customerRoutes);


app.get('/', function(req, res){
    res.send("hello world");
})



app.listen(process.env.PORT, () => {
    console.log(`Server listening on ${process.env.PORT}`);
});


// app.use('/api/auth', require('./routes/auth'));
// app.use('/api/restaurant', require('./routes/restaurants'));
// const cloudinaryconnection=require("./config/cloudinary");
// cloudinaryconnection();