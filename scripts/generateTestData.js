/**
 * @file generateTestData.js
 * @description This script generates a specified number of test entity records and inserts them directly into the MongoDB database.
 *              Entities are marked with a "[LOAD_TEST]" prefix in their name for easy identification and cleanup.
 *
 * Usage:
 *   node scripts/generateTestData.js [count]
 *
 * Arguments:
 *   [count] (optional): The number of entities to generate. Defaults to 10 if not provided.
 *
 * Prerequisites:
 *   - MongoDB connection string configured in a .env file (DB_URL).
 *   - `mongoose` and `@faker-js/faker` installed as dependencies.
 *
 * Example:
 *   node scripts/generateTestData.js 1000  // Generates 1000 test entities
 */

const mongoose = require('mongoose');
const { faker } = require('@faker-js/faker');
const Entity = require('../src/models/entity'); // Adjust path as necessary
const dotenv = require('dotenv');

// Load environment variables from .env file
dotenv.config({ path: './.env' });

// Dummy IDs for amenities and space types for the generated entities
// Replace these with actual ObjectId strings from your database if specific linking is required.
const amenties = [
  "669f6e5225c481546a39498a",
  "669f6e5225c481546a39498b",
  "669f6e5225c481546a39498c"
]

const spacetypes = [
  "669f6e5225c481546a39498d",
  "669f6e5225c481546a39498e",
  "669f6e5225c481546a39498f"
]

/**
 * Generates an array of fake entity objects.
 * Each entity's name is prefixed with "[LOAD_TEST]" to facilitate cleanup.
 * @param {number} count The number of entities to generate.
 * @returns {Array<object>} An array of fake entity objects.
 */
const generateEntities = async (count) => {
  const entities = [];
  for (let i = 0; i < count; i++) {
    const entity = {
      name: `[LOAD_TEST] ${faker.company.name()}`, // Unique prefix for identification
      email: faker.internet.email(),
      contact_no: faker.phone.number(),
      address: null, // Placeholder, can be linked to a real Address ID if needed
      opening_time: '09:00',
      closing_time: '18:00',
      status: 'Open',
      activity_status: 'Active',
      audit_status: 'Approved',
      allowIndividualBooking: faker.datatype.boolean(),
      pricePerHour: faker.commerce.price({ min: 100, max: 500 }),
      pricePerDay: faker.commerce.price({ min: 500, max: 2000 }),
      pricePerMonth: faker.commerce.price({ min: 5000, max: 20000 }),
      walletBalance: 0,
      location: {
        type: 'Point',
        coordinates: [
          faker.location.longitude(),
          faker.location.latitude(),
        ],
      },
      amenities: amenties.map(item => ({amenity:item})), // Using dummy amenity IDs
      spacetypes: spacetypes.map(item => ({spacetype:item})), // Using dummy space type IDs
      // owner: null, // Placeholder for owner ID if needed
      // Other fields can be added/customized as per the Entity model schema
    };
    entities.push(entity);
  }
  return entities;
};

/**
 * Main function to connect to MongoDB, generate entities, and insert them.
 */
const run = async () => {
  try {
    await mongoose.connect(process.env.DB_URL);
    console.log('Connected to MongoDB');

    // Parse the number of entities from command line arguments, default to 10
    const count = process.argv[2] ? parseInt(process.argv[2]) : 10;
    console.log(`Generating ${count} entities...`);

    const entities = await generateEntities(count);
    await Entity.insertMany(entities); // Efficient bulk insert

    console.log('Successfully generated test data.');
  } catch (error) {
    console.error('Error generating test data:', error);
  } finally {
    mongoose.disconnect(); // Ensure disconnection even if errors occur
    console.log('Disconnected from MongoDB');
  }
};

// Execute the script
run();
