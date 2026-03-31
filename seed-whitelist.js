const mongoose = require('mongoose');
require('dotenv').config();
const DevWhitelist = require('./src/models/devWhitelist');

/**
 * Seed script to add emails to the shadow autofill whitelist.
 * Run with: node seed-whitelist.js <email> [name]
 */

const seed = async () => {
  const email = process.argv[2];
  const name = process.argv[3] || 'Tester';

  if (!email) {
    console.error('Please provide an email: node seed-whitelist.js user@example.com');
    process.exit(1);
  }

  try {
    const dbUrl = process.env.DB_URL || process.env.MONGO_URI;
    await mongoose.connect(dbUrl);
    console.log('Connected to MongoDB.');

    const tester = await DevWhitelist.findOneAndUpdate(
      { email: email.toLowerCase() },
      { name, isActive: true },
      { upsert: true, new: true }
    );

    console.log(`SUCCESS: ${email} is now whitelisted for Shadow Autofill.`);
    console.log(tester);
    
    await mongoose.connection.close();
  } catch (error) {
    console.error('Seeding failed:', error);
    process.exit(1);
  }
};

seed();
