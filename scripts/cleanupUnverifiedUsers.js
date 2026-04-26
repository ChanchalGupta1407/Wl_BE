/**
 * scripts/cleanupUnverifiedUsers.js
 * 
 * This script identifies and removes users who have registered but never verified their email.
 * It performs a deep cleanup, removing all associated data (bookings, transactions, etc.)
 * similar to the manual cleanup scripts.
 * 
 * Usage:
 *   NODE_ENV=production node scripts/cleanupUnverifiedUsers.js [--dry-run] [--hard-delete] [--days 7]
 */

const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('../src/models/user');

// Load environment variables
dotenv.config();

const DB_URI = (process.env.MONGODB_URI || process.env.DB_URL || '').trim();
const args = process.argv.slice(2);
const isDryRun = args.includes('--dry-run');
const isHardDelete = args.includes('--hard-delete');
const dayArg = args.find(a => a.startsWith('--days='));
const daysThreshold = dayArg ? parseInt(dayArg.split('=')[1]) : 7;

if (!DB_URI) {
  console.error('Error: MONGODB_URI or DB_URL is not defined in environment variables.');
  process.exit(1);
}

// Map of collections and their user-reference fields for cascading deletion
const DELETION_MAP = [
  { coll: 'bookings', field: 'user_id' },
  { coll: 'notifications', field: 'userId' },
  { coll: 'wallettransactions', field: 'user_id' },
  { coll: 'paymenttransactions', field: 'user_id' },
  { coll: 'supporttickets', field: 'user_id' },
  { coll: 'feedbacks', field: 'user_id' },
  { coll: 'messages', field: 'sender' },
  { coll: 'eventregistrations', field: 'user_id' },
  { coll: 'venuepresences', field: 'user_id' },
  { coll: 'creditpoints', field: 'user_id' },
  { coll: 'activesubscriptions', field: 'user_id' },
  { coll: 'bankdetails', field: 'user_id' },
];

async function cleanup() {
  try {
    console.log(`Connecting to database...`);
    await mongoose.connect(DB_URI);
    console.log('Connected to MongoDB.');

    const cutoffDate = new Date(Date.now() - daysThreshold * 24 * 60 * 60 * 1000);
    
    console.log(`\n--- CONFIGURATION ---`);
    console.log(`Target: Users where isVerified is NOT true AND authProvider is NOT google`);
    console.log(`Age: Created before ${cutoffDate.toISOString()} (${daysThreshold} days ago)`);
    console.log(`Mode: ${isDryRun ? 'DRY RUN (no changes will be made)' : 'LIVE EXECUTION'}`);
    console.log(`Action: ${isHardDelete ? 'HARD DELETE (permanent purge of user + all related data)' : 'SOFT DELETE (sets isDeleted=true)'}`);

    const query = {
      isVerified: { $ne: true },
      authProvider: { $ne: 'google' },
      createdAt: { $lt: cutoffDate },
      isDeleted: { $ne: true } // Don't process already deleted users
    };

    // Identify target users
    const targetUsers = await User.find(query).select('_id email name entity_id').lean();
    const userIds = targetUsers.map(u => u._id);
    const usersWithEntities = targetUsers.filter(u => u.entity_id);

    console.log(`\nFound ${userIds.length} users matching criteria.`);
    if (usersWithEntities.length > 0) {
      console.log(` - Note: ${usersWithEntities.length} of these users have an associated entity_id.`);
    }

    if (userIds.length === 0) {
      console.log('No users to clean up.');
      await mongoose.disconnect();
      return;
    }

    if (isDryRun) {
      const db = mongoose.connection.db;
      
      // Count affected entities (owned by these users)
      const affectedEntitiesCount = await db.collection('entities').countDocuments({ owner: { $in: userIds } });
      
      console.log('\nSample users to be processed:');
      targetUsers.slice(0, 20).forEach(u => {
        let info = ` - ${u.email} (${u.name || 'No Name'}) [${u._id}]`;
        if (u.entity_id) info += ` | Entity: ${u.entity_id}`;
        console.log(info);
      });
      if (userIds.length > 20) console.log(` ... and ${userIds.length - 20} more.`);
      
      if (affectedEntitiesCount > 0) {
        console.log(`\n[AFFECTED] entities: ${affectedEntitiesCount} venues would be soft-deleted.`);
      }

      console.log('\nDry run complete. No data was modified.');
    } else {
      if (isHardDelete) {
        console.log(`\nStarting HARD PURGE for ${userIds.length} users...`);

        const db = mongoose.connection.db;

        // 1. Cascading deletes from map
        for (const item of DELETION_MAP) {
          const res = await db.collection(item.coll).deleteMany({ [item.field]: { $in: userIds } });
          if (res.deletedCount > 0) {
            console.log(`[CLEANED] ${item.coll}: Removed ${res.deletedCount} associated records.`);
          }
        }

        // 2. Pull from arrays (Conversations)
        const convRes = await db.collection('conversations').updateMany(
          { participants: { $in: userIds } },
          { $pull: { participants: { $in: userIds } } }
        );
        if (convRes.modifiedCount > 0) {
          console.log(`[UPDATED] conversations: Removed users from ${convRes.modifiedCount} participant arrays.`);
        }

        // 3. Handle Entity Ownership (Soft delete entities owned by these users)
        const entityRes = await db.collection('entities').updateMany(
          { owner: { $in: userIds } },
          { $set: { owner: null, isDeleted: true } }
        );
        if (entityRes.modifiedCount > 0) {
          console.log(`[UPDATED] entities: Soft-deleted ${entityRes.modifiedCount} venues owned by these users.`);
        }

        // 4. Final: Delete the User records
        const userRes = await User.deleteMany({ _id: { $in: userIds } });
        console.log(`\nSUCCESS: PERMANENTLY REMOVED ${userRes.deletedCount} USERS AND ALL RELATED DATA.`);
      } else {
        // Soft Delete
        const result = await User.updateMany({ _id: { $in: userIds } }, { $set: { isDeleted: true } });
        console.log(`\nSUCCESS: Soft deleted ${result.modifiedCount} users (marked isDeleted=true).`);
        console.log(`Note: Soft delete does not remove associated data records.`);
      }
    }

    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  } catch (err) {
    console.error('An error occurred during cleanup:', err);
    process.exit(1);
  }
}

cleanup();
