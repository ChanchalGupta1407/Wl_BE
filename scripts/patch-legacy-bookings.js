#!/usr/bin/env node

/**
 * patch-legacy-bookings.js
 *
 * One-time migration script to backfill `starts_at` and `ends_at` for
 * bookings created with the old data structure (booking_start_date +
 * booking_start_time / booking_end_time) that are missing the new fields.
 *
 * Usage:
 *   DRY RUN (preview only, no writes):
 *     node scripts/patch-legacy-bookings.js
 *
 *   APPLY CHANGES:
 *     node scripts/patch-legacy-bookings.js --apply
 *
 * Requires DB_URL env variable (reads from .env automatically).
 */

require('dotenv').config();
const mongoose = require('mongoose');

const DB_URL = process.env.DB_URL;
const DRY_RUN = !process.argv.includes('--apply');

async function run() {
  if (!DB_URL) {
    console.error('❌  DB_URL not found in environment. Set it in .env or pass it directly.');
    process.exit(1);
  }

  console.log(`\n🔧  Legacy Booking Patcher`);
  console.log(`   Mode: ${DRY_RUN ? '🔍 DRY RUN (no writes)' : '⚡ APPLY (writing to DB)'}`);
  console.log(`   DB:   ${DB_URL.replace(/\/\/.*@/, '//<credentials>@')}\n`);

  await mongoose.connect(DB_URL);
  console.log('✅  Connected to MongoDB\n');

  const db = mongoose.connection.db;
  const bookingsCol = db.collection('bookings');

  // Find bookings that have legacy fields but are missing starts_at or ends_at
  const query = {
    $and: [
      { booking_start_date: { $exists: true, $ne: null } },
      { booking_start_time: { $exists: true, $ne: null } },
      { booking_end_time: { $exists: true, $ne: null } },
      {
        $or: [
          { starts_at: { $exists: false } },
          { starts_at: null },
          { ends_at: { $exists: false } },
          { ends_at: null },
        ],
      },
    ],
  };

  const legacyBookings = await bookingsCol.find(query).toArray();

  if (legacyBookings.length === 0) {
    console.log('✨  No legacy bookings found that need patching. All good!');
    await mongoose.disconnect();
    return;
  }

  console.log(`📋  Found ${legacyBookings.length} booking(s) to patch:\n`);

  let patched = 0;
  let errors = 0;

  for (const booking of legacyBookings) {
    try {
      const startDate = new Date(booking.booking_start_date);
      const endDate = booking.booking_end_date ? new Date(booking.booking_end_date) : startDate;

      const [sh, sm] = booking.booking_start_time.split(':').map(Number);
      const [eh, em] = booking.booking_end_time.split(':').map(Number);

      if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) {
        throw new Error(
          `Invalid time format: start="${booking.booking_start_time}", end="${booking.booking_end_time}"`,
        );
      }

      // Build UTC midnight of the date portions
      const startDayUTC = Date.UTC(
        startDate.getUTCFullYear(),
        startDate.getUTCMonth(),
        startDate.getUTCDate(),
      );
      const endDayUTC = Date.UTC(
        endDate.getUTCFullYear(),
        endDate.getUTCMonth(),
        endDate.getUTCDate(),
      );

      const starts_at = new Date(startDayUTC + (sh * 60 + sm) * 60000);
      const ends_at = new Date(endDayUTC + (eh * 60 + em) * 60000);

      // Also ensure booking_start_minutes / booking_end_minutes are set
      const startMinutes = sh * 60 + sm;
      let endMinutes = eh * 60 + em;
      if (endMinutes <= startMinutes && booking.booking_type === 'Day') {
        endMinutes += 24 * 60;
      }

      console.log(`  📌 Booking ${booking._id}`);
      console.log(`     Status: ${booking.booking_status}`);
      console.log(
        `     Old:  ${booking.booking_start_date} @ ${booking.booking_start_time} → ${booking.booking_end_time}`,
      );
      console.log(
        `     New:  starts_at=${starts_at.toISOString()}  ends_at=${ends_at.toISOString()}`,
      );

      if (!DRY_RUN) {
        await bookingsCol.updateOne(
          { _id: booking._id },
          {
            $set: {
              starts_at,
              ends_at,
              booking_start_minutes: startMinutes,
              booking_end_minutes: endMinutes,
            },
          },
        );
        console.log(`     ✅  Patched!\n`);
      } else {
        console.log(`     🔍  Would patch (dry run)\n`);
      }

      patched++;
    } catch (err) {
      console.error(`  ❌  Error patching booking ${booking._id}: ${err.message}\n`);
      errors++;
    }
  }

  console.log(`\n${'─'.repeat(50)}`);
  console.log(`📊  Summary:`);
  console.log(`    Total found:  ${legacyBookings.length}`);
  console.log(`    ${DRY_RUN ? 'Would patch' : 'Patched'}:   ${patched}`);
  console.log(`    Errors:       ${errors}`);

  if (DRY_RUN && patched > 0) {
    console.log(`\n💡  Run with --apply to write changes:`);
    console.log(`    node scripts/patch-legacy-bookings.js --apply`);
  }

  await mongoose.disconnect();
  console.log('\n✅  Done. Disconnected from MongoDB.\n');
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
