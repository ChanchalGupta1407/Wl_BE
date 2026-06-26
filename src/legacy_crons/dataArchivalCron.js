const mongoose = require('mongoose');
const Booking = require('../models/booking');
const PaymentTransaction = require('../models/paymentTransaction');
const WalletTransaction = require('../models/walletTransaction');
const DataArchive = require('../models/dataArchive');
const logger = require('../utils/logger');

/**
 * Archives old data to the DataArchive collection and removes it from the primary collection.
 * @param {mongoose.Model} Model - The primary Mongoose model.
 * @param {object} query - Filter to select documents for archival.
 * @param {string} collectionName - Name used in the archive.
 */
const archiveDocuments = async (Model, query, collectionName) => {
  const docs = await Model.find(query).limit(500).lean();

  if (docs.length === 0) return 0;

  const archiveEntries = docs.map((doc) => ({
    originalId: doc._id,
    collectionName,
    data: doc,
    originalCreatedAt: doc.createdAt,
    originalUpdatedAt: doc.updatedAt,
  }));

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    await DataArchive.insertMany(archiveEntries, { session });
    await Model.deleteMany({ _id: { $in: docs.map((d) => d._id) } }, { session });

    await session.commitTransaction();
    logger.info(`[Archival] Successfully archived ${docs.length} records from ${collectionName}`);
    return docs.length;
  } catch (error) {
    await session.abortTransaction();
    logger.error(`[Archival] Failed to archive records from ${collectionName}:`, error);
    return 0;
  } finally {
    session.endSession();
  }
};

const runDataArchival = async () => {
  logger.info('[Archival] Starting data archival process...');

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  let totalArchived = 0;

  // 1. Archive Old Payment Transactions (> 30 days, completed or failed)
  totalArchived += await archiveDocuments(
    PaymentTransaction,
    {
      status: { $in: ['completed', 'failed', 'refunded'] },
      createdAt: { $lt: thirtyDaysAgo },
    },
    'PaymentTransaction',
  );

  // 2. Archive Old Wallet Transactions (> 30 days, completed or failed)
  totalArchived += await archiveDocuments(
    WalletTransaction,
    {
      status: { $in: ['completed', 'failed', 'reversed'] },
      createdAt: { $lt: thirtyDaysAgo },
    },
    'WalletTransaction',
  );

  // 3. Archive Old Bookings (> 90 days, COMPLETED or CANCELLED)
  totalArchived += await archiveDocuments(
    Booking,
    {
      booking_status: { $in: ['COMPLETED', 'CANCELLED'] },
      ends_at: { $lt: ninetyDaysAgo },
    },
    'Booking',
  );

  logger.info(`[Archival] Data archival process complete. Total records moved: ${totalArchived}`);
  return totalArchived;
};

module.exports = { runDataArchival };
