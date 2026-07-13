require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/user');
const Entity = require('../models/entity');

const MONGO_URI = process.env.DB_URL || 'mongodb://localhost:27017/workleisure_restaurant';

const DRY_RUN = process.argv.includes('--dry-run');

async function processPhoneNumbers() {
  try {
    if (DRY_RUN) {
      console.log('=========================================');
      console.log('       DRY RUN MODE ENABLED             ');
      console.log('   (No changes will be saved to DB)     ');
      console.log('=========================================');
    }

    console.log(`Connecting to MongoDB: ${MONGO_URI}`);
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB successfully.');

    // Regex for exactly 10 digits
    const tenDigitRegex = /^\d{10}$/;

    // 1. Process Users
    console.log('\n--- Processing Users ---');
    const users = await User.find({ contact_no: { $regex: tenDigitRegex } });
    console.log(`Found ${users.length} users with 10-digit phone numbers.`);

    let userUpdates = 0;
    let userErrors = 0;

    for (const user of users) {
      const oldNo = user.contact_no;
      const newNo = `+91${oldNo}`;

      try {
        // Check if the new number already exists to avoid unique constraint error
        const existing = await User.findOne({ contact_no: newNo });
        if (existing) {
          console.warn(
            `[SKIP] User ${user.name} (${user._id}): ${newNo} already exists in another record.`,
          );
          userErrors++;
          continue;
        }

        if (DRY_RUN) {
          console.log(`[DRY RUN] User ${user.name}: Would update ${oldNo} -> ${newNo}`);
          userUpdates++;
        } else {
          user.contact_no = newNo;
          await user.save({ validateBeforeSave: false }); // Skip validation for legacy data
          console.log(`[OK] User ${user.name}: ${oldNo} -> ${newNo}`);
          userUpdates++;
        }
      } catch (err) {
        console.error(`[ERROR] User ${user._id}: ${err.message}`);
        userErrors++;
      }
    }

    // 2. Process Entities
    console.log('\n--- Processing Entities ---');
    const entities = await Entity.find({ contact_no: { $regex: tenDigitRegex } });
    console.log(`Found ${entities.length} entities with 10-digit phone numbers.`);

    let entityUpdates = 0;
    let entityErrors = 0;

    for (const entity of entities) {
      const oldNo = entity.contact_no;
      const newNo = `+91${oldNo}`;

      try {
        // Check if the new number already exists
        const existing = await Entity.findOne({ contact_no: newNo });
        if (existing) {
          console.warn(
            `[SKIP] Entity ${entity.name} (${entity._id}): ${newNo} already exists in another record.`,
          );
          entityErrors++;
          continue;
        }

        if (DRY_RUN) {
          console.log(`[DRY RUN] Entity ${entity.name}: Would update ${oldNo} -> ${newNo}`);
          entityUpdates++;
        } else {
          entity.contact_no = newNo;
          await entity.save({ validateBeforeSave: false });
          console.log(`[OK] Entity ${entity.name}: ${oldNo} -> ${newNo}`);
          entityUpdates++;
        }
      } catch (err) {
        console.error(`[ERROR] Entity ${entity._id}: ${err.message}`);
        entityErrors++;
      }
    }

    console.log('\n--- Final Summary ---');
    if (DRY_RUN) {
      console.log(`[DRY RUN] Users:    Would update ${userUpdates}, ${userErrors} skipped/errors.`);
      console.log(
        `[DRY RUN] Entities: Would update ${entityUpdates}, ${entityErrors} skipped/errors.`,
      );
      console.log('\nNo changes were committed.');
    } else {
      console.log(`Users:    ${userUpdates} updated, ${userErrors} skipped/errors.`);
      console.log(`Entities: ${entityUpdates} updated, ${entityErrors} skipped/errors.`);
    }
  } catch (error) {
    console.error('FATAL ERROR:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB.');
  }
}

processPhoneNumbers();
