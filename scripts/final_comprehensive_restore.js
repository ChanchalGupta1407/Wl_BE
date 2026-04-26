require('dotenv').config();
const mongoose = require('mongoose');

// Models
const Booking = require('../src/models/booking');
const PaymentTransaction = require('../src/models/paymentTransaction');
const WalletTransaction = require('../src/models/walletTransaction');
const DataArchive = require('../src/models/dataArchive');

const IS_DRY_RUN = process.argv.includes('--dry-run');

async function finalRestore() {
  const mongoUri = process.env.DB_URL || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('ERROR: No DB_URL found.');
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected. Mode: ${IS_DRY_RUN ? 'DRY RUN' : 'PRODUCTION RESTORE'}\n`);

  const allArchives = await DataArchive.find({}).lean();
  
  let stats = {
    bookingsRestored: 0,
    bookingsRecoveredFromTX: 0,
    paymentsRestored: 0,
    walletsRestored: 0
  };

  const session = await mongoose.startSession();
  if (!IS_DRY_RUN) session.startTransaction();

  try {
    // --- 1. RESTORE STANDARD BOOKINGS ---
    const standardBookings = allArchives.filter(a => a.collectionName === 'Booking');
    console.log(`[Step 1] Found ${standardBookings.length} standard bookings in archive.`);
    for (const entry of standardBookings) {
      if (!IS_DRY_RUN) {
        await Booking.updateOne({ _id: entry.data._id }, { $set: entry.data }, { upsert: true, session });
        await DataArchive.deleteOne({ _id: entry._id }, { session });
      }
      stats.bookingsRestored++;
    }

    // --- 2. RECOVER EMBEDDED BOOKINGS (The "Lost" ones) ---
    const paymentArchives = allArchives.filter(a => a.collectionName === 'PaymentTransaction');
    console.log(`[Step 2] Scanning ${paymentArchives.length} archived payments for embedded bookings...`);
    
    for (const entry of paymentArchives) {
      const tx = entry.data;
      if (tx.bookingData) {
        const bId = tx.bookingData._id || tx.bookingId;
        // Check if this booking is already restored or exists
        const alreadyRestored = standardBookings.some(sb => sb.data._id.toString() === bId.toString());
        
        if (!alreadyRestored) {
          console.log(` -> Found lost booking ${bId} inside TX ${tx._id}. Recovering...`);
          if (!IS_DRY_RUN) {
            await Booking.updateOne({ _id: bId }, { $set: tx.bookingData }, { upsert: true, session });
          }
          stats.bookingsRecoveredFromTX++;
        }
      }
    }

    // --- 3. RESTORE ALL PAYMENTS ---
    console.log(`[Step 3] Restoring ${paymentArchives.length} Payment Transactions...`);
    for (const entry of paymentArchives) {
      if (!IS_DRY_RUN) {
        await PaymentTransaction.updateOne({ _id: entry.data._id }, { $set: entry.data }, { upsert: true, session });
        await DataArchive.deleteOne({ _id: entry._id }, { session });
      }
      stats.paymentsRestored++;
    }

    // --- 4. RESTORE ALL WALLETS ---
    const walletArchives = allArchives.filter(a => a.collectionName === 'WalletTransaction');
    console.log(`[Step 4] Restoring ${walletArchives.length} Wallet Transactions...`);
    for (const entry of walletArchives) {
      if (!IS_DRY_RUN) {
        await WalletTransaction.updateOne({ _id: entry.data._id }, { $set: entry.data }, { upsert: true, session });
        await DataArchive.deleteOne({ _id: entry._id }, { session });
      }
      stats.walletsRestored++;
    }

    if (!IS_DRY_RUN) {
      await session.commitTransaction();
      console.log('\n✅ RESTORATION SUCCESSFUL. DATA MOVED BACK TO PRIMARY COLLECTIONS.');
    } else {
      console.log('\n[DRY RUN] Finished scan. No database mutations performed.');
    }

    console.log(`\n--- Final Restoration Report ---`);
    console.log(`- Bookings (from Archive):    ${stats.bookingsRestored}`);
    console.log(`- Bookings (Recovered from TX): ${stats.bookingsRecoveredFromTX}`);
    console.log(`- Payment Transactions:       ${stats.paymentsRestored}`);
    console.log(`- Wallet Transactions:        ${stats.walletsRestored}`);
    console.log(`- Total Unique Bookings:      ${stats.bookingsRestored + stats.bookingsRecoveredFromTX}`);
    console.log(`--------------------------------\n`);

  } catch (error) {
    if (!IS_DRY_RUN) await session.abortTransaction();
    console.error('\n❌ CRITICAL ERROR DURING RESTORATION:', error);
  } finally {
    session.endSession();
    await mongoose.disconnect();
  }
}

finalRestore();
