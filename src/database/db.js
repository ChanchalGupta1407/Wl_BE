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

    // Ensure legacy index on promocodes is removed so events can share promo codes
    try {
      const promoCollection = mongoose.connection.collection('promocodes');
      const indexes = await promoCollection.indexes();
      if (indexes.some((idx) => idx.name === 'code_1_entity_id_1')) {
        await promoCollection.dropIndex('code_1_entity_id_1');
        logger.info('[DB Migration] Dropped superseded code_1_entity_id_1 index from promocodes');
      }
    } catch (indexErr) {
      // Ignore if collection does not exist or index is already absent
      logger.debug('[DB Migration] Promocodes index check: %s', indexErr.message);
    }
  } catch (err) {
    logger.error('MongoDB connection failed', err);
    process.exit(1);
  }
};

module.exports = connectDB;
