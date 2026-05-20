const mongoose = require('mongoose');
const dotenv = require('dotenv');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

// Load environment variables
dotenv.config();

// Import Models
const User = require('./src/models/user');

const MONGODB_URI = process.env.DB_URL || 'mongodb://localhost:27017/workleisure';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const askQuestion = (query) => {
  return new Promise(resolve => rl.question(query, resolve));
};

async function extractUserData() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully.\n');

    console.log('Options:');
    console.log('1. Fetch all users');
    console.log('2. Fetch users registered in the last X days');
    const choice = await askQuestion('Select an option (1 or 2): ');

    let query = {};

    if (choice === '2') {
      const daysStr = await askQuestion('Enter the number of days (e.g., 7): ');
      const days = parseInt(daysStr, 10);

      if (isNaN(days) || days <= 0) {
        console.log('Invalid number of days.');
        process.exit(1);
      }

      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - days);
      query = { createdAt: { $gte: pastDate } };

      console.log(`\nFetching users registered since ${pastDate.toLocaleDateString()}...\n`);
    } else if (choice !== '1') {
      console.log('Invalid option selected.');
      process.exit(1);
    } else {
      console.log('\nFetching all users...\n');
    }

    const users = await User.find(query, 'name email contact_no createdAt').sort({ createdAt: -1 }).lean();

    const EXCLUDED_PATTERNS = ['manyusaxena16', 'abhimanyusaxena1998', 'abhimanyu@deotechsolutions'];

    const filteredUsers = users.filter(u => {
      const email = (u.email || '').toLowerCase();
      return !EXCLUDED_PATTERNS.some(pattern => email.includes(pattern.toLowerCase()));
    });

    if (filteredUsers.length === 0) {
      console.log('No users found after filtering.');
      return;
    }

    console.log(`Found ${filteredUsers.length} users (Filtered from ${users.length} raw records).\n`);

    const userList = filteredUsers.map(u => ({
      Name: u.name || 'N/A',
      Email: u.email || 'N/A',
      Phone: u.contact_no || 'N/A',
      JoinedDate: u.createdAt ? new Date(u.createdAt).toLocaleString() : 'N/A'
    }));

    console.log('--- REGISTERED USERS SUMMARY ---');
    console.table(userList);

    const exportCsv = await askQuestion('\nWould you like to export these results to a CSV file? (y/N): ');
    
    if (exportCsv.toLowerCase() === 'y') {
      const headers = ['Name', 'Email', 'Phone', 'JoinedDate'];
      const csvRows = [headers.join(',')];
      
      userList.forEach(u => {
        // Prepend a tab to the phone number so Excel treats it as text and doesn't convert to scientific notation
        const phoneSafe = u.Phone ? `\t${u.Phone}` : '';
        const row = [
          `"${u.Name.replace(/"/g, '""')}"`,
          `"${u.Email.replace(/"/g, '""')}"`,
          `"${phoneSafe.replace(/"/g, '""')}"`,
          `"${u.JoinedDate.replace(/"/g, '""')}"`
        ];
        csvRows.push(row.join(','));
      });
      
      const fileName = `users_export_${Date.now()}.csv`;
      const filePath = path.join(__dirname, fileName);
      fs.writeFileSync(filePath, csvRows.join('\n'));
      console.log(`\nResults successfully exported to: ${filePath}`);
    }

  } catch (error) {
    console.error('Error extracting user data:', error);
  } finally {
    rl.close();
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB.');
  }
}

extractUserData();
