const dotenv = require('dotenv');
dotenv.config();
const mongoose = require('mongoose');

const connectDB = async (mongoUri) => {
  try {
    const connectionString = mongoUri || process.env.DB_URL;
    if (!connectionString) {
      throw new Error('MongoDB connection string not provided.');
    }
    await mongoose.connect(connectionString);
    console.log('MongoDB connected');
  } catch (err) {
    console.error('MongoDB connection failed', err);
    process.exit(1);
  }
};

module.exports = connectDB;
