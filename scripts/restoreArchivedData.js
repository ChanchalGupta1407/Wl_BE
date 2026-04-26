/**
 * ONE-TIME RESTORATION SCRIPT
 * 
 * Restores all archived Bookings, PaymentTransactions, and WalletTransactions
 * from the DataArchive collection back into their original collections.
 * 
 * Usage:
 *   node scripts/restoreArchivedData.js
 * 
 * Requires MONGODB_URI environment variable (or uses .env file).
 * 
 * IMPORTANT: Run this ONCE after deploying the cron fix. It is idempotent —
 * running it again will simply report 0 documents restored.
 */

require('dotenv').config();
const mongoose = require('mongoose');

// Models
const Booking = require('../src/models/booking');
const PaymentTransaction = require('../src/models/paymentTransaction');
const WalletTransaction = require('../src/models/walletTransaction');
const DataArchive = require('../src/models/dataArchive');

const BATCH_SIZE = 200;

const modelMap = {
  Booking,
  PaymentTransaction,
  WalletTransaction,
};

/**
 * Restores archived documents for a given collection back to their original model.
 * Works in batches with transactions for safety.
 */
const restoreCollection = async (collectionName) => {
  const Model = modelMap[collectionName];
  if (!Model) {
    console.log(`[SKIP] No model mapping for collection: ${collectionName}`);
    return 0;
  }

  let totalRestored = 0;
  let hasMore = true;

  while (hasMore) {
    const archivedDocs = await DataArchive.find({ collectionName })
      .limit(BATCH_SIZE)
      .lean();

    if (archivedDocs.length === 0) {
      hasMore = false;
      break;
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      // Extract the original documents from the archive
      const originalDocs = archivedDocs.map((doc) => doc.data);

      // Re-insert into the original collection. Use insertMany with ordered:false
      // so that if some docs already exist (e.g. partial previous run), it continues.
      await Model.insertMany(originalDocs, { session, ordered: false }).catch((err) => {
        // BulkWriteError code 11000 = duplicate key (doc already restored)
        if (err.code === 11000 || err.writeErrors?.every((e) => e.code === 11000)) {
          console.log(
            `[INFO] Some ${collectionName} docs already existed (duplicates skipped).`,
          );
        } else {
          throw err;
        }
      });

      // Remove restored entries from the archive
      const archivedIds = archivedDocs.map((doc) => doc._id);
      await DataArchive.deleteMany({ _id: { $in: archivedIds } }, { session });

      await session.commitTransaction();
      totalRestored += archivedDocs.length;
      console.log(
        `[${collectionName}] Restored batch of ${archivedDocs.length} (total: ${totalRestored})`,
      );
    } catch (error) {
      await session.abortTransaction();
      console.error(`[ERROR] Failed to restore batch for ${collectionName}:`, error.message);
      hasMore = false; // Stop on error to prevent infinite loop
    } finally {
      session.endSession();
    }
  }

  return totalRestored;
};

const main = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('ERROR: No MONGODB_URI or MONGO_URI found in environment. Aborting.');
    process.exit(1);
  }

  console.log('Connecting to MongoDB...');
  await mongoose.connect(mongoUri);
  console.log('Connected.\n');

  // Show what's in the archive before we start
  for (const collectionName of Object.keys(modelMap)) {
    const count = await DataArchive.countDocuments({ collectionName });
    console.log(`[Archive] ${collectionName}: ${count} documents to restore`);
  }
  console.log('');

  // Restore each collection
  let grandTotal = 0;
  for (const collectionName of Object.keys(modelMap)) {
    const restored = await restoreCollection(collectionName);
    grandTotal += restored;
    console.log(`[DONE] ${collectionName}: ${restored} documents restored.\n`);
  }

  console.log(`\n=== RESTORATION COMPLETE ===`);
  console.log(`Total documents restored: ${grandTotal}`);

  // Verify archive is empty for these collections
  for (const collectionName of Object.keys(modelMap)) {
    const remaining = await DataArchive.countDocuments({ collectionName });
    if (remaining > 0) {
      console.warn(`[WARNING] ${remaining} ${collectionName} docs still in archive!`);
    }
  }

  await mongoose.disconnect();
  console.log('Disconnected from MongoDB. Done.');
};

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
