require('dotenv').config();
const mongoose = require('mongoose');
const Entity = require('../models/entity');

const MONGO_URI = process.env.DB_URL || 'mongodb://localhost:27017/workleisure_restaurant';

async function migrateOperatingHours() {
  try {
    console.log(`Connecting to MongoDB: ${MONGO_URI}`);
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB successfully.');

    const entities = await Entity.find({});
    console.log(`Found ${entities.length} entities to migrate.`);

    let migratedCount = 0;
    let skippedCount = 0;

    for (const entity of entities) {
      let needsSave = false;
      const weekly = entity.weeklyAvailability;

      if (weekly && typeof weekly.get === 'function') {
        const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

        days.forEach((day) => {
          const dayInfo = weekly.get(day);
          if (dayInfo) {
            // Check if legacy fields exist and shifts is empty/missing
            if (dayInfo.open && dayInfo.close && (!dayInfo.shifts || dayInfo.shifts.length === 0)) {
              dayInfo.shifts = [
                {
                  open: dayInfo.open,
                  close: dayInfo.close,
                },
              ];
              // We don't delete open/close here because Mongoose strict mode might
              // automatically handle it, but we can set them to undefined if we want to force unset.
              dayInfo.open = undefined;
              dayInfo.close = undefined;
              weekly.set(day, dayInfo);
              needsSave = true;
            }
          }
        });
      }

      // Also clean up global opening_time / closing_time
      if (entity.opening_time || entity.closing_time) {
        entity.opening_time = undefined;
        entity.closing_time = undefined;
        needsSave = true;
      }

      if (needsSave) {
        // Use markModified for Maps
        entity.markModified('weeklyAvailability');
        await entity.save({ validateBeforeSave: false }); // Skip validation in case of other legacy issues
        migratedCount++;
        process.stdout.write('.');
      } else {
        skippedCount++;
      }
    }

    console.log(`\nMigration complete! Migrated: ${migratedCount}, Skipped: ${skippedCount}`);
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

migrateOperatingHours();
