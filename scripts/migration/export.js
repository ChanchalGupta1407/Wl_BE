/**
 * @fileoverview This script exports data from specified MongoDB collections into JSON files.
 * It connects to a MongoDB database (source) and fetches all documents from the given models,
 * saving each model's data into a separate JSON file in the 'data' subdirectory.
 *
 * Usage:
 *   node scripts/migration/export.js [MongoDB_URL] [modelName1] [modelName2] ...
 *
 * Arguments:
 *   [MongoDB_URL]: Optional. The connection string for the source MongoDB database.
 *                  Example: "mongodb+srv://user:pass@host/source_db?retryWrites=true&w=majority"
 *                  If omitted, the script will attempt to use the DB_URL from the project's .env file.
 *   [modelName1] [modelName2] ...: A space-separated list of model names (e.g., 'MasterData', 'Plan', 'User').
 *                                  These names should correspond to the filenames (without .js extension)
 *                                  in the 'src/models/' directory. At least one model name is required.
 *
 * Example:
 *   node scripts/migration/export.js "mongodb://localhost:27017/dev_db" MasterData Plan User
 *   node scripts/migration/export.js MasterData Plan User // Uses DB_URL from .env
 *
 * Output:
 *   For each specified model, a JSON file (e.g., 'MasterData.json', 'Plan.json') will be created
 *   in the 'scripts/migration/data/' directory, containing an array of documents from that collection.
 */
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const connectDB = require('../../src/database/db'); // Adjust path as necessary

const exportData = async (mongoUri, modelNames) => {
  if (!modelNames || modelNames.length === 0) {
    console.error('Please provide at least one model name to export.');
    process.exit(1);
  }

  try {
    await connectDB(mongoUri);
    console.log('Connected to MongoDB for data export.');

    const dataDir = path.join(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir);
    }

    for (const modelName of modelNames) {
      try {
        // Dynamically require the model
        const Model = require(path.join('../../src/models', modelName));
        const data = await Model.find({}).lean();
        const filePath = path.join(dataDir, `${modelName}.json`);
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
        console.log(`Exported ${data.length} entries for ${modelName} to ${filePath}`);
      } catch (modelError) {
        console.error(`Error exporting model ${modelName}:`, modelError);
      }
    }

    console.log('Data export complete.');
  } catch (error) {
    console.error('Error during data export:', error);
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

exportData(mongoUri, modelNames);
