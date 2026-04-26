require('dotenv').config();
const mongoose = require('mongoose');
const DataArchive = require('../src/models/dataArchive');

async function check() {
  const mongoUri = process.env.DB_URL || process.env.MONGO_URI;
  await mongoose.connect(mongoUri);
  
  const db = mongoose.connection.db;
  
  const resCount = await db.collection('reservations').countDocuments();
  const bookCount = await db.collection('bookings').countDocuments();
  console.log(`Main collection 'bookings' count: ${bookCount}`);
  console.log(`Main collection 'reservations' count: ${resCount}`);
  
  console.log('\nScanning DataArchive for potential bookings with non-standard names...');
  const allArchives = await DataArchive.find({}).lean();
  
  let potentialBookings = 0;
  allArchives.forEach(doc => {
    // Check if data has booking-specific fields
    const d = doc.data;
    if (d && (d.booking_type || d.booking_name || d.table_no || d.no_of_guests)) {
      if (doc.collectionName !== 'Booking') {
        console.log(`[POTENTIAL] Found item with booking fields but collectionName='${doc.collectionName}': ID=${doc._id}`);
      }
      potentialBookings++;
    }
  });
  
  console.log(`\nTotal items with booking fields in DataArchive: ${potentialBookings}`);
  
  await mongoose.disconnect();
}

check();
