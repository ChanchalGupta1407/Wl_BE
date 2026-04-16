const mongoose = require('mongoose');
const axios = require('axios');
const path = require('path');
require('dotenv').config();

// Import necessary utilities
// Note: We use relative paths based on the script location in the 'scripts' folder
const connectDB = require('../src/database/db');
const Entity = require('../src/models/entity');
const { uploadStreamToS3 } = require('../src/utils/s3Uploader');

async function optimizeExistingImages() {
  try {
    // 1. Connect to Database
    await connectDB();
    console.log('Connected to database.');

    // 2. Find Entities that have images
    const entities = await Entity.find({
      images: { $exists: true, $not: { $size: 0 } },
    });

    console.log(`Checking ${entities.length} entities for optimization requirements...`);
    let count = 0;

    for (const entity of entities) {
      const imgLen = entity.images.length;
      const optLen = entity.optimizedImages ? entity.optimizedImages.length : 0;

      if (optLen >= imgLen) continue; // Already fully optimized

      count++;
      console.log(`Processing Entity: ${entity.name} (${entity._id})`);

      const newOptimizedImages = [...(entity.optimizedImages || [])];
      let updated = false;

      for (let i = 0; i < entity.images.length; i++) {
        // Skip if this specific index already has an optimized version
        if (newOptimizedImages[i]) continue;

        const imageUrl = entity.images[i];
        console.log(`  Optimizing image ${i + 1}/${entity.images.length}: ${imageUrl}`);

        try {
          // Download image
          const response = await axios({
            url: imageUrl,
            method: 'GET',
            responseType: 'arraybuffer',
          });

          const buffer = Buffer.from(response.data);
          const urlObj = new URL(imageUrl);
          const pathname = urlObj.pathname;
          // Format as S3 Key (e.g. "uploads/xyz.jpg")
          const originalKey = pathname.startsWith('/') ? pathname.substring(1) : pathname;

          // Upload with optimization flag
          const uploadResult = await uploadStreamToS3(buffer, originalKey, 'image/webp', true);

          if (uploadResult && uploadResult.Location) {
            newOptimizedImages[i] = uploadResult.Location;
            updated = true;
            console.log(`    Successfully optimized: ${uploadResult.Location}`);
          }
        } catch (err) {
          console.error(`    Failed to optimize image ${imageUrl}:`, err.message);
        }
      }

      if (updated) {
        await Entity.updateOne(
          { _id: entity._id },
          { $set: { optimizedImages: newOptimizedImages } },
        );
        console.log(
          `  Updated entity ${entity._id} with ${newOptimizedImages.length} optimized images.`,
        );
      }
    }

    console.log(`Migration completed successfully. Processed ${count} entities.`);
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

optimizeExistingImages();
