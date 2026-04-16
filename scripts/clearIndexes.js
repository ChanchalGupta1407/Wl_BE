/**
 * @file clearIndexes.js
 * @description Smartly discovers all Mongoose models and clears their non-ID indexes.
 *              Includes audit logging, collection filtering, and summary statistics.
 *
 * Usage:
 *   node scripts/clearIndexes.js                          # DRY RUN — list all indexes
 *   node scripts/clearIndexes.js --execute                # DROP all non-_id indexes
 *   node scripts/clearIndexes.js --collection events      # DRY RUN — events only
 *   node scripts/clearIndexes.js --execute --collection events entities  # DROP for specific collections
 *
 * Flags:
 *   --execute               Actually drop the indexes (default is dry-run)
 *   --collection <names>    Target specific collection(s) only
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// 1. Load Environment
dotenv.config({ path: path.join(__dirname, '../.env') });

// 2. Logger — use project logger for audit trail in logs/combined.log
let logger;
try {
  logger = require('../src/utils/logger');
} catch {
  // Fallback if logger has issues (e.g., missing winston)
  logger = {
    info: console.log,
    warn: console.warn,
    error: console.error,
  };
}

// 3. Parse CLI Arguments
const args = process.argv.slice(2);
const EXECUTE = args.includes('--execute');

const parseCollectionFilter = () => {
  const idx = args.indexOf('--collection');
  if (idx === -1) return null;
  // Collect all args after --collection until next flag or end
  const collections = [];
  for (let i = idx + 1; i < args.length; i++) {
    if (args[i].startsWith('--')) break;
    collections.push(args[i].toLowerCase());
  }
  return collections.length > 0 ? collections : null;
};

const COLLECTION_FILTER = parseCollectionFilter();
const MODELS_DIR = path.join(__dirname, '../src/models');

/**
 * Recursively find all .js files in a directory, skipping non-model utility files.
 */
const SKIP_FILES = new Set(['connection.js', 'db.js', 'index.js']);

const getModelFiles = (dir, fileList = []) => {
  const files = fs.readdirSync(dir);
  files.forEach((file) => {
    const filePath = path.join(dir, file);
    if (fs.statSync(filePath).isDirectory()) {
      getModelFiles(filePath, fileList);
    } else if (file.endsWith('.js') && !SKIP_FILES.has(file)) {
      fileList.push(filePath);
    }
  });
  return fileList;
};

const run = async () => {
  const stats = { totalCollections: 0, totalIndexesFound: 0, totalDropped: 0, totalErrors: 0 };

  try {
    if (!process.env.DB_URL) {
      throw new Error('DB_URL not found in .env');
    }

    const modeLabel = EXECUTE ? '🚨 EXECUTION (Deleting Indexes)' : '🔍 DRY RUN (Listing Only)';
    const filterLabel = COLLECTION_FILTER
      ? `Filtering: [${COLLECTION_FILTER.join(', ')}]`
      : 'All collections';

    logger.info(`[clearIndexes] Starting — Mode: ${modeLabel} | ${filterLabel}`);
    console.log(`\n🚀 Index Management`);
    console.log(`📡 Mode: ${modeLabel}`);
    console.log(`🎯 Scope: ${filterLabel}`);

    // --- Discover and register models ---
    const modelFiles = getModelFiles(MODELS_DIR);
    console.log(`📝 Discovered ${modelFiles.length} model files in src/models.\n`);

    const registeredBefore = mongoose.modelNames().length;
    modelFiles.forEach((file) => {
      try {
        require(file);
      } catch (err) {
        // Only warn, don't crash — some files may be utilities, not models
        logger.warn(`[clearIndexes] Skipped ${path.basename(file)}: ${err.message}`);
      }
    });
    const registeredAfter = mongoose.modelNames().length;
    console.log(
      `✅ Registered ${registeredAfter - registeredBefore} new Mongoose models (${registeredAfter} total).\n`,
    );

    // --- Connect to DB ---
    await mongoose.connect(process.env.DB_URL);
    logger.info('[clearIndexes] Connected to MongoDB');
    console.log('✅ Connected to MongoDB\n');

    // --- Process each model ---
    const models = mongoose.modelNames().sort();

    for (const modelName of models) {
      const Model = mongoose.model(modelName);
      const collection = Model.collection;
      const collectionName = collection.name;

      // Apply collection filter if specified
      if (COLLECTION_FILTER && !COLLECTION_FILTER.includes(collectionName.toLowerCase())) {
        continue;
      }

      stats.totalCollections++;

      let indexes;
      try {
        indexes = await collection.indexes();
      } catch (err) {
        // Collection might not exist yet in the DB
        console.log(`--------------------------------------------------`);
        console.log(`📦 ${collectionName} [${modelName}]`);
        console.log(`  ⚠️ Could not read indexes: ${err.message}`);
        continue;
      }

      const droppableIndexes = indexes.filter((idx) => idx.name !== '_id_');

      console.log(`--------------------------------------------------`);
      console.log(
        `📦 ${collectionName} [${modelName}] — ${droppableIndexes.length} droppable index(es)`,
      );

      if (droppableIndexes.length === 0) {
        console.log('  ℹ️ No extra indexes to drop.');
        continue;
      }

      stats.totalIndexesFound += droppableIndexes.length;

      for (const idx of droppableIndexes) {
        const keyStr = JSON.stringify(idx.key);

        if (!EXECUTE) {
          console.log(`  🔍 [WILL DROP] ${idx.name} ${keyStr}`);
        } else {
          try {
            process.stdout.write(`  🔥 Dropping ${idx.name} ${keyStr}... `);
            await collection.dropIndex(idx.name);
            process.stdout.write(`✅\n`);
            stats.totalDropped++;
            logger.info(`[clearIndexes] Dropped ${collectionName}.${idx.name} ${keyStr}`);
          } catch (err) {
            process.stdout.write(`❌ ${err.message}\n`);
            stats.totalErrors++;
            logger.error(
              `[clearIndexes] Failed to drop ${collectionName}.${idx.name}: ${err.message}`,
            );
          }
        }
      }
    }

    // --- Summary ---
    console.log(`\n==================================================`);
    console.log(`📊 SUMMARY`);
    console.log(`==================================================`);
    console.log(`  Collections scanned : ${stats.totalCollections}`);
    console.log(`  Indexes found       : ${stats.totalIndexesFound}`);
    if (EXECUTE) {
      console.log(`  Indexes dropped     : ${stats.totalDropped}`);
      console.log(`  Errors              : ${stats.totalErrors}`);
    }
    console.log(`==================================================`);

    if (!EXECUTE) {
      console.log(`\n💡 To delete, run:\n   node scripts/clearIndexes.js --execute`);
      if (!COLLECTION_FILTER) {
        console.log(`   node scripts/clearIndexes.js --execute --collection events entities`);
      }
    } else {
      console.log(`\n💡 Restart the application to let Mongoose recreate required indexes.`);
    }

    logger.info(
      `[clearIndexes] Complete — Scanned: ${stats.totalCollections}, Found: ${stats.totalIndexesFound}, Dropped: ${stats.totalDropped}, Errors: ${stats.totalErrors}`,
    );
  } catch (error) {
    console.error('\n💥 Critical Error:', error.message);
    logger.error(`[clearIndexes] Critical: ${error.message}`);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 Disconnected from MongoDB');
    process.exit(0);
  }
};

run();
