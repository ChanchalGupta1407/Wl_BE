require('dotenv').config();

const express = require('express');
const connectDB = require('./database/db');
const reservationRoutes = require("./routes/reservation");
const auditRoutes = require("./routes/audit");
const subscriptionRoutes = require("./routes/subscription");
const feedbackRoutes = require("./routes/feedback");
const notificationRoutes = require("./routes/notification");
const tableRoutes = require("./routes/tables");
const amenityRoutes = require("./routes/amenities");
const spacetypeRoutes = require("./routes/space-type");


const app = express();

app.use(express.json());


connectDB();

app.use("/api", reservationRoutes);
app.use("/api", auditRoutes);
app.use("/api", subscriptionRoutes);
app.use("/api", feedbackRoutes);
app.use("/api", notificationRoutes);
app.use("/api", tableRoutes);
app.use("/api", amenityRoutes);
app.use("/api", spacetypeRoutes);

app.get('/', function(req, res){
    res.send("hello world");
})

app.listen(3000, () => {
    console.log('Server listening on port 3000');
});