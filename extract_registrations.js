const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config();

// Import Models
const User = require('./src/models/user');

const MONGODB_URI = process.env.DB_URL || 'mongodb://localhost:27017/workleisure';

async function extractUserData() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully.');

    console.log('Fetching all users...');
    const users = await User.find({}, 'name email contact_no createdAt').lean();

    const EXCLUDED_PATTERNS = ['manyusaxena16', 'abhimanyusaxena1998', 'abhimanyu@deotechsolutions'];

    const filteredUsers = users.filter(u => {
      const email = (u.email || '').toLowerCase();
      return !EXCLUDED_PATTERNS.some(pattern => email.includes(pattern.toLowerCase()));
    });

    if (filteredUsers.length === 0) {
      console.log('No users found after filtering.');
      return;
    }

    console.log(`Found ${filteredUsers.length} users (Filtered from ${users.length}).\n`);

    // List: Names, Emails, Phone Numbers, and Join Date
    const userList = filteredUsers.map(u => {
      return {
        Name: u.name || 'N/A',
        Email: u.email || 'N/A',
        Phone: u.contact_no || 'N/A',
        JoinedDate: u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'
      };
    });

    console.log('--- ALL REGISTERED USERS CONTACT INFO ---');
    console.table(userList);

    // Optional: Output as CSV-like format or JSON if needed
    // console.log(JSON.stringify(userList, null, 2));

  } catch (error) {
    console.error('Error extracting user data:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

extractUserData();
