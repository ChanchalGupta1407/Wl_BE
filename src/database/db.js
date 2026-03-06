const mongoose = require('mongoose');
const logger = require('../utils/logger');


const connectDB = async (mongoUri) => {
  try {
    const connectionString = mongoUri || process.env.DB_URL;
    if (!connectionString) {
      throw new Error('MongoDB connection string not provided.');
    }
    await mongoose.connect(connectionString);
    logger.info('MongoDB connected');
  } catch (err) {
    logger.error('MongoDB connection failed', err);
    process.exit(1);
  }
};


module.exports = connectDB;
