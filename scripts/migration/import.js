/**
 * @fileoverview This script imports data from JSON files (previously exported) into specified MongoDB collections.
 * It connects to a MongoDB database (target) and upserts documents based on a configurable unique key for each model.
 *
 * Usage:
 *   node scripts/migration/import.js [MongoDB_URL] [modelName1] [modelName2] ...
 *
 * Arguments:
 *   [MongoDB_URL]: Optional. The connection string for the target MongoDB database.
 *                  Example: "mongodb+srv://user:pass@host/target_db?retryWrites=true&w=majority"
 *                  If omitted, the script will attempt to use the DB_URL from the project's .env file.
 *   [modelName1] [modelName2] ...: A space-separated list of model names (e.g., 'MasterData', 'Plan', 'User').
 *                                  These names should correspond to the filenames (without .js extension)
 *                                  in the 'src/models/' directory and to the JSON files in 'scripts/migration/data/'.
 *                                  At least one model name is required.
 *
 * Configuration (uniqueKeys object):
 *   The 'uniqueKeys' object at the top of this script defines which field(s) should be used to uniquely identify
 *   documents for upsert operations.
 *   - For each model you intend to import, you MUST add an entry to this object.
 *   - The key should be the model name (e.g., 'MasterData').
 *   - The value should be an array of strings, where each string is a field name that,
 *     in combination, forms a unique identifier for a document in that collection.
 *   - Example: `masterData: ['type', 'value']` means documents will be upserted based on the combination of their 'type' and 'value' fields.
 *
 * Example:
 *   node scripts/migration/import.js "mongodb://localhost:27017/prod_db" MasterData Plan User
 *   node scripts/migration/import.js MasterData Plan User // Uses DB_URL from .env
 *
 * Behavior:
 *   - For each document in the corresponding JSON file, the script will attempt to find a matching document
 *     in the target database using the configured 'uniqueKeys'.
 *   - If a match is found, the existing document will be updated with the data from the JSON file (upsert).
 *   - If no match is found, a new document will be inserted.
 *   - The '_id' field from the JSON data is removed before upserting, allowing MongoDB to generate a new '_id'
 *     or use an existing one if the unique key matches.
 */
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const connectDB = require('../../src/database/db'); // Adjust path as necessary

// Configuration for unique keys for upserting
const uniqueKeys = {
  masterData: ['type', 'value'],
  plan: ['planId'],
  user: ['email'],
  // Add other models and their unique keys here
  // e.g., 'booking': ['bookingId']
};

const importData = async (mongoUri, modelNames) => {
  if (!modelNames || modelNames.length === 0) {
    console.error('Please provide at least one model name to import.');
    process.exit(1);
  }

  try {
    await connectDB(mongoUri);
    console.log('Connected to MongoDB for data import.');

    const dataDir = path.join(__dirname, 'data');

    for (const modelName of modelNames) {
      const filePath = path.join(dataDir, `${modelName}.json`);
      if (!fs.existsSync(filePath)) {
        console.log(`${modelName}.json not found, skipping import.`);
        continue;
      }

      const keys = uniqueKeys[modelName];
      if (!keys) {
        console.error(`No unique key configuration found for model ${modelName}. Skipping import.`);
        continue;
      }

      try {
        const Model = require(path.join('../../src/models', modelName));
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

        for (const item of data) {
          const query = {};
          for (const key of keys) {
            query[key] = item[key];
          }

          delete item._id;
          await Model.findOneAndUpdate(query, item, {
            upsert: true,
            new: true,
            setDefaultsOnInsert: true,
          });
        }
        console.log(`Imported/Updated ${data.length} entries for ${modelName}.`);
      } catch (modelError) {
        console.error(`Error importing model ${modelName}:`, modelError);
      }
    }

    console.log('Data import complete.');
  } catch (error) {
    console.error('Error during data import:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
};

// Parse command-line arguments
let mongoUri;
let modelNames;

const firstArg = process.argv[2];

if (firstArg && (firstArg.startsWith('mongodb://') || firstArg.startsWith('mongodb+srv://'))) {
  mongoUri = firstArg;
  modelNames = process.argv.slice(3);
} else {
  mongoUri = undefined; // Will fall back to DB_URL from .env
  modelNames = process.argv.slice(2);
}

importData(mongoUri, modelNames);
