/**
 * @file cleanupTestData.js
 * @description This script connects to the MongoDB database and deletes all entity records
 *              that were created for load testing purposes. It identifies these entities
 *              by the "[LOAD_TEST]" prefix in their 'name' field.
 *
 * Usage:
 *   node scripts/cleanupTestData.js
 *
 * Prerequisites:
 *   - MongoDB connection string configured in a .env file (DB_URL).
 *   - `mongoose` installed as a dependency.
 *
 * Example:
 *   node scripts/cleanupTestData.js // Deletes all entities with "[LOAD_TEST]" in their name
 */

const mongoose = require('mongoose');
const Entity = require('../src/models/entity'); // Adjust path as necessary
const dotenv = require('dotenv');

// Load environment variables from .env file
dotenv.config({ path: './.env' });

/**
 * Main function to connect to MongoDB and delete test entities.
 */
const run = async () => {
  try {
    await mongoose.connect(process.env.DB_URL);
    console.log('Connected to MongoDB');

    console.log('Deleting test data...');
    // Delete all entities where the 'name' field starts with '[LOAD_TEST]'
    const result = await Entity.deleteMany({ name: /^\[LOAD_TEST\]/ });
    console.log(`Successfully deleted ${result.deletedCount} test entities.`);

  } catch (error) {
    console.error('Error cleaning up test data:', error);
  } finally {
    mongoose.disconnect(); // Ensure disconnection even if errors occur
    console.log('Disconnected from MongoDB');
  }
};

// Execute the script
run();