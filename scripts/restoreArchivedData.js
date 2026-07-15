/**
 * ONE-TIME RESTORATION SCRIPT
 *
 * Restores all archived Bookings, PaymentTransactions, and WalletTransactions
 * from the DataArchive collection back into their original collections.
 *
 * Usage:
 *   node scripts/restoreArchivedData.js [--dry-run]
 *
 * Flags:
 *   --dry-run : Counts documents and logs intent without performing any database mutations.
 *
 * Requires MONGODB_URI environment variable (or uses .env file).
 */

require('dotenv').config();
const mongoose = require('mongoose');

// Models
const Booking = require('../src/models/booking');
const PaymentTransaction = require('../src/models/paymentTransaction');
const WalletTransaction = require('../src/models/walletTransaction');
const DataArchive = require('../src/models/dataArchive');

const BATCH_SIZE = 500;
const IS_DRY_RUN = process.argv.includes('--dry-run');

const modelMap = {
  Booking,
  PaymentTransaction,
  WalletTransaction,
};

/**
 * Restores archived documents for a given collection back to their original model.
 */
const restoreCollection = async (collectionName) => {
  const Model = modelMap[collectionName];
  if (!Model) {
    console.log(`[SKIP] No model mapping found for: ${collectionName}`);
    return 0;
  }

  let totalRestored = 0;
  let hasMore = true;

  if (IS_DRY_RUN) {
    const count = await DataArchive.countDocuments({ collectionName });
    console.log(`[DRY RUN] Would restore ${count} documents for ${collectionName}`);
    return count;
  }

  console.log(`[START] Restoring ${collectionName}...`);

  while (hasMore) {
    const archivedDocs = await DataArchive.find({ collectionName }).limit(BATCH_SIZE).lean();

    if (archivedDocs.length === 0) {
      hasMore = false;
      break;
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const originalDocs = archivedDocs.map((doc) => doc.data);

      // Re-insert into the original collection
      await Model.insertMany(originalDocs, { session, ordered: false }).catch((err) => {
        if (
          err.code === 11000 ||
          (err.writeErrors && err.writeErrors.every((e) => e.code === 11000))
        ) {
          // Some documents already exist, which is fine for idempotency
        } else {
          throw err;
        }
      });

      // Remove from archive
      const archivedIds = archivedDocs.map((doc) => doc._id);
      await DataArchive.deleteMany({ _id: { $in: archivedIds } }, { session });

      await session.commitTransaction();
      totalRestored += archivedDocs.length;
      process.stdout.write(`\r[${collectionName}] Restored: ${totalRestored} documents...`);
    } catch (error) {
      await session.abortTransaction();
      console.error(`\n[ERROR] Failed during batch for ${collectionName}:`, error.message);
      hasMore = false;
    } finally {
      session.endSession();
    }
  }

  console.log(`\n[DONE] Finished ${collectionName}.`);
  return totalRestored;
};

const main = async () => {
  if (IS_DRY_RUN) {
    console.log('--------------------------------------------------');
    console.log('!!! RUNNING IN DRY RUN MODE - NO DATA WILL BE MOVED !!!');
    console.log('--------------------------------------------------\n');
  }

  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('ERROR: No MONGODB_URI found in environment.');
    process.exit(1);
  }

  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(mongoUri);
    console.log('Connected.\n');

    const collections = Object.keys(modelMap);
    let grandTotal = 0;

    for (const col of collections) {
      const count = await restoreCollection(col);
      grandTotal += count;
    }

    console.log(`\n==================================================`);
    console.log(`${IS_DRY_RUN ? 'DRY RUN' : 'RESTORATION'} COMPLETE`);
    console.log(`Total documents processed: ${grandTotal}`);
    console.log(`==================================================\n`);
  } catch (error) {
    console.error('Fatal error during execution:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
};

main();
