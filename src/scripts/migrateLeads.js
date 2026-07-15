/**
 * @file migrateLeads.js
 * @description One-time migration script to populate the new `leads` collection
 *              from two legacy sources:
 *
 *  Source A — users collection where (isLead: true OR professional OTP-abandoned)
 *  Source B — enquiries collection (Contact Us form submissions)
 *
 * Run ONCE before deploying the refactored backend:
 *   node src/scripts/migrateLeads.js
 *
 * The script is idempotent — it checks for an existing lead by email before inserting,
 * so running it multiple times is safe.
 *
 * ⚠️  IMPORTANT: Run this with a stable DB connection and BEFORE you remove lead_*
 *     fields from the User schema.
 */

require('dotenv').config();
const mongoose = require('mongoose');

// Load models
const User = require('../models/user');
const Lead = require('../models/lead');
const Enquiry = require('../models/enquirySchema');

const DB_URI = process.env.MONGO_URI || process.env.DATABASE_URL;

if (!DB_URI) {
  console.error('❌  No MONGO_URI or DATABASE_URL found in environment. Aborting.');
  process.exit(1);
}

/* ── helpers ────────────────────────────────────────────────────────── */

const parseTags = (tags) => {
  if (Array.isArray(tags)) return tags.filter(Boolean);
  return String(tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
};

const isProfessionalLead = (user) => {
  if (user?.isDeleted === true) return false;
  if (user?.isLead === true) return true;
  return (
    user?.role === 'professional' &&
    user?.isVerified === true &&
    (user?.isNewUser === true || !user?.contact_no || !user?.name || !user?.email)
  );
};

/* ── migrate user-based leads ───────────────────────────────────────── */

async function migrateUserLeads() {
  console.log('\n▶  Migrating user-based leads (isLead: true / OTP-abandoned)…');

  const users = await User.find({ role: 'professional', isVerified: true }, null, {
    _includeDeleted: true,
  })
    .select(
      'name email contact_no isLead isNewUser isDeleted leadStatus leadSource leadOwner leadCity leadTags leadNotes leadNextFollowUp leadLastActivity leadActivities createdAt updatedAt',
    )
    .lean();

  const candidates = users.filter(isProfessionalLead);
  console.log(`   Found ${candidates.length} user-based lead candidates.`);

  let created = 0;
  let skipped = 0;
  let errors = 0;

  for (const user of candidates) {
    try {
      const normalizedEmail = String(user.email || '')
        .trim()
        .toLowerCase();
      if (!normalizedEmail) {
        skipped++;
        continue;
      }

      const existing = await Lead.findOne({ email: normalizedEmail });
      if (existing) {
        skipped++;
        continue;
      }

      const activities =
        Array.isArray(user.leadActivities) && user.leadActivities.length > 0
          ? user.leadActivities.map((a) => ({
              type: a.type || 'system',
              text: a.text || '(migrated)',
              actor: a.actor || 'system',
              date: a.date || user.createdAt,
            }))
          : [
              {
                type: 'system',
                text: 'Lead migrated from email OTP signup flow.',
                actor: 'system',
                date: user.createdAt,
              },
            ];

      await Lead.create({
        name: user.name || null,
        email: normalizedEmail,
        phone: user.contact_no || null,
        status: user.leadStatus || 'New',
        source: user.leadSource || 'Email OTP',
        sourceType: 'email_otp',
        owner: user.leadOwner || null,
        city: user.leadCity || null,
        tags: parseTags(user.leadTags),
        notes: user.leadNotes || null,
        nextFollowUp: user.leadNextFollowUp || null,
        lastActivity: user.leadLastActivity || user.updatedAt || user.createdAt,
        // Preserve the link back to the original User document
        userId: user._id,
        activities,
        isDeleted: user.isDeleted || false,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });

      created++;
    } catch (err) {
      errors++;
      console.error(`   ⚠️  Failed to migrate user ${user._id} (${user.email}): ${err.message}`);
    }
  }

  console.log(
    `   ✅  User leads → created: ${created}, skipped (already exist): ${skipped}, errors: ${errors}`,
  );
  return { created, skipped, errors };
}

/* ── migrate enquiry leads ──────────────────────────────────────────── */

async function migrateEnquiryLeads() {
  console.log('\n▶  Migrating Contact Us enquiries…');

  const enquiries = await Enquiry.find({}).lean();
  console.log(`   Found ${enquiries.length} enquiry records.`);

  let created = 0;
  let skipped = 0;
  let errors = 0;

  for (const enq of enquiries) {
    try {
      const normalizedEmail = String(enq.email || '')
        .trim()
        .toLowerCase();
      if (!normalizedEmail) {
        skipped++;
        continue;
      }

      const existing = await Lead.findOne({ email: normalizedEmail });
      if (existing) {
        skipped++;
        continue;
      }

      const fullName = [enq.firstName, enq.lastName].filter(Boolean).join(' ').trim();

      await Lead.create({
        name: fullName || enq.firstName || null,
        email: normalizedEmail,
        phone: enq.phoneNumber || null,
        status: 'New',
        source: 'Contact Us',
        sourceType: 'contact_us',
        notes: enq.message || null,
        lastActivity: enq.createdAt,
        activities: [
          {
            type: 'system',
            text: 'Lead migrated from Contact Us form submission.',
            actor: 'system',
            date: enq.createdAt,
          },
        ],
        createdAt: enq.createdAt,
        updatedAt: enq.updatedAt,
      });

      created++;
    } catch (err) {
      errors++;
      console.error(`   ⚠️  Failed to migrate enquiry ${enq._id} (${enq.email}): ${err.message}`);
    }
  }

  console.log(
    `   ✅  Enquiry leads → created: ${created}, skipped (already exist): ${skipped}, errors: ${errors}`,
  );
  return { created, skipped, errors };
}

/* ── main ────────────────────────────────────────────────────────────── */

async function main() {
  console.log('🚀  WorkLeisure — Lead Migration Script');
  console.log('━'.repeat(50));
  console.log(`   Connecting to: ${DB_URI.replace(/:\/\/.*@/, '://***@')}`);

  await mongoose.connect(DB_URI);
  console.log('   ✅  Connected to MongoDB.\n');

  const userResult = await migrateUserLeads();
  const enquiryResult = await migrateEnquiryLeads();

  const totalCreated = userResult.created + enquiryResult.created;
  const totalSkipped = userResult.skipped + enquiryResult.skipped;
  const totalErrors = userResult.errors + enquiryResult.errors;

  console.log('\n' + '━'.repeat(50));
  console.log('📊  Migration Summary');
  console.log(`   Total created : ${totalCreated}`);
  console.log(`   Total skipped : ${totalSkipped}`);
  console.log(`   Total errors  : ${totalErrors}`);
  console.log('━'.repeat(50));

  if (totalErrors > 0) {
    console.warn('\n⚠️  Some records failed — check the logs above.');
  } else {
    console.log('\n✅  Migration completed successfully.');
  }

  await mongoose.disconnect();
  process.exit(totalErrors > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\n❌  Fatal migration error:', err);
  mongoose.disconnect();
  process.exit(1);
});
