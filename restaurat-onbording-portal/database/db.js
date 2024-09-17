const dotenv = require('dotenv');

dotenv.config();
const mongoose = require("mongoose")

const connectDB = async () => {
    try {
      const connectionURL = process.env.DB_URL;
      await mongoose.connect(connectionURL);
      console.log("MongoDB connected");
    } catch (err) {
      console.error("MongoDB connection failed", err);
      process.exit(1);
    }
  };
  
  module.exports = connectDB;