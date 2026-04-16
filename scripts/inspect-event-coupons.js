/**
 * Diagnostic script: inspect (and optionally fix) coupon expiry dates for a specific event.
 *
 * Usage:
 *   node scripts/inspect-event-coupons.js <eventId> [--fix]
 *
 * Without --fix  : prints each coupon's code, expiryDate, and whether it is currently expired.
 * With    --fix  : clears (sets to '') the expiryDate on any coupon that is flagged as expired,
 *                  so it becomes a non-expiring coupon. Use only when the date was set incorrectly.
 *
 * Example:
 *   node scripts/inspect-event-coupons.js 69d618801d1e8b1353ea7ef2
 *   node scripts/inspect-event-coupons.js 69d618801d1e8b1353ea7ef2 --fix
 */

require('dotenv').config();
const mongoose = require('mongoose');
const Event = require('../src/models/event');

const [, , eventId, flag] = process.argv;
const shouldFix = flag === '--fix';

if (!eventId) {
  console.error('Usage: node scripts/inspect-event-coupons.js <eventId> [--fix]');
  process.exit(1);
}

// Mirrors the fixed parseDateOnly from eventPricingService.js (Date.UTC version)
const parseDateOnly = (value) => {
  if (!value) return null;
  const normalizedValue = String(value).trim();
  const dateOnlyMatch = normalizedValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (dateOnlyMatch) {
    const [, year, month, day] = dateOnlyMatch;
    const ms = Date.UTC(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999);
    return Number.isNaN(ms) ? null : new Date(ms);
  }

  const date = new Date(normalizedValue);
  return Number.isNaN(date.getTime()) ? null : date;
};

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  console.log('Connected to MongoDB\n');

  const event = await Event.findById(eventId).lean({ getters: true });

  if (!event) {
    console.error(`Event not found: ${eventId}`);
    process.exit(1);
  }

  console.log(`Event: "${event.title}" (${event._id})`);
  console.log(`Status: ${event.status} | PricingType: ${event.pricingType}\n`);

  const coupons = Array.isArray(event.coupons) ? event.coupons : [];

  if (!coupons.length) {
    console.log('No coupons attached to this event.');
    process.exit(0);
  }

  const now = Date.now();
  const expiredIds = [];

  coupons.forEach((coupon, i) => {
    const expiry = parseDateOnly(coupon.expiryDate);
    const isExpired = expiry ? expiry.getTime() < now : false;

    console.log(`Coupon ${i + 1}: ${coupon.code || '(no code)'}`);
    console.log(`  isActive    : ${coupon.isActive}`);
    console.log(`  expiryDate  : ${JSON.stringify(coupon.expiryDate)} (raw stored value)`);
    console.log(`  parsed      : ${expiry ? expiry.toISOString() : 'null (no expiry)'}`);
    console.log(
      `  status      : ${isExpired ? '❌ EXPIRED' : expiry ? '✅ VALID' : '✅ NO EXPIRY'}`,
    );
    console.log('');

    if (isExpired) expiredIds.push(coupon._id?.toString());
  });

  if (!shouldFix) {
    if (expiredIds.length) {
      console.log(
        `Found ${expiredIds.length} expired coupon(s). Re-run with --fix to clear their expiryDate.`,
      );
    } else {
      console.log('No expired coupons found (parsed with the fixed UTC-based logic).');
    }
    await mongoose.disconnect();
    return;
  }

  // --fix: clear expiryDate on expired coupons so they become non-expiring
  if (!expiredIds.length) {
    console.log('Nothing to fix — no expired coupons found.');
    await mongoose.disconnect();
    return;
  }

  const result = await Event.updateOne(
    { _id: eventId },
    {
      $set: {
        'coupons.$[elem].expiryDate': '',
      },
    },
    {
      arrayFilters: [
        { 'elem._id': { $in: expiredIds.map((id) => new mongoose.Types.ObjectId(id)) } },
      ],
    },
  );

  console.log(
    `Fixed ${result.modifiedCount > 0 ? expiredIds.length : 0} coupon(s) — expiryDate cleared.`,
  );
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
