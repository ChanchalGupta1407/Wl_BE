const mongoose = require('mongoose');
const dotenv = require('dotenv');
const readline = require('readline');

// Load environment variables
dotenv.config();

// Import Models
const Event = require('./src/models/event');
const EventRegistration = require('./src/models/eventRegistration');
const User = require('./src/models/user');

const MONGODB_URI = process.env.DB_URL || 'mongodb://localhost:27017/workleisure';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const askQuestion = (query) => {
  return new Promise(resolve => rl.question(query, resolve));
};

async function run() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully.\n');

    console.log('Options:');
    console.log('1. Choose from a list of events');
    console.log('2. Get registrations from the last X days');
    const choice = await askQuestion('Select an option (1 or 2): ');

    let registrations = [];

    if (choice === '1') {
      // Fetch all events sorted by start date descending
      const events = await Event.find({}, 'title startDateTime').sort({ startDateTime: -1 }).lean();
      if (events.length === 0) {
        console.log('No events found.');
        process.exit(0);
      }

      console.log('\nAvailable Events (sorted by start date descending):');
      events.forEach((ev, index) => {
        const dateStr = ev.startDateTime ? new Date(ev.startDateTime).toLocaleDateString() : 'No Date';
        console.log(`${index + 1}. ${ev.title} (${dateStr})`);
      });

      const eventIndexStr = await askQuestion(`\nSelect an event (1-${events.length}): `);
      const eventIndex = parseInt(eventIndexStr, 10) - 1;

      if (isNaN(eventIndex) || eventIndex < 0 || eventIndex >= events.length) {
        console.log('Invalid selection.');
        process.exit(1);
      }

      const selectedEvent = events[eventIndex];
      console.log(`\nFetching registrations for event: ${selectedEvent.title}...\n`);

      registrations = await EventRegistration.find({ eventId: selectedEvent._id })
        .populate('userId', 'name email contact_no')
        .populate('eventId', 'title')
        .lean();

    } else if (choice === '2') {
      const daysStr = await askQuestion('Enter the number of days (e.g., 7): ');
      const days = parseInt(daysStr, 10);

      if (isNaN(days) || days <= 0) {
        console.log('Invalid number of days.');
        process.exit(1);
      }

      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - days);

      console.log(`\nFetching registrations from ${pastDate.toLocaleDateString()} to now...\n`);

      registrations = await EventRegistration.find({ createdAt: { $gte: pastDate } })
        .populate('userId', 'name email contact_no')
        .populate('eventId', 'title')
        .lean();

    } else {
      console.log('Invalid option selected.');
      process.exit(1);
    }

    if (registrations.length === 0) {
      console.log('No registrations found based on the selected criteria.');
    } else {
      // Build summary table data
      const summaryTable = registrations.map(reg => {
        const user = reg.userId || {};
        // const event = reg.eventId || {};
        return {
          // 'Event Title': event.title || 'N/A',
          'User Name': user.name || 'N/A',
          'User Email': user.email || 'N/A',
          'User Phone': user.contact_no || 'N/A',
          'Booked Seats': reg.bookedSeats || 0,
          'Total Amount': reg.totalAmount || 0,
          'Payment Status': reg.paymentStatus || 'N/A',
          'Registered On': reg.createdAt ? new Date(reg.createdAt).toLocaleString() : 'N/A'
        };
      });

      console.log(`Found ${registrations.length} registrations.\n`);
      console.table(summaryTable);
      
      // Calculate summary metrics
      const totalSeats = registrations.reduce((sum, r) => sum + (r.bookedSeats || 0), 0);
      const totalRevenue = registrations.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
      
      console.log('\n--- Summary Metrics ---');
      console.log(`Total Registrations : ${registrations.length}`);
      console.log(`Total Seats Booked  : ${totalSeats}`);
      console.log(`Total Revenue       : ${totalRevenue}`);

      const exportCsv = await askQuestion('\nWould you like to export these results to a CSV file? (y/N): ');
      
      if (exportCsv.toLowerCase() === 'y') {
        // Extract headers from the first object in summaryTable
        if (summaryTable.length > 0) {
          const headers = Object.keys(summaryTable[0]);
          const csvRows = [headers.join(',')];
          
          summaryTable.forEach(rowObj => {
            const row = headers.map(header => {
              let val = rowObj[header] !== undefined && rowObj[header] !== null ? String(rowObj[header]) : '';
              // If it looks like a phone number (e.g. starts with + or contains mostly numbers and is long), prepend a tab to force Excel to treat it as text
              if (header.toLowerCase().includes('phone') || /^\+?\d{10,15}$/.test(val)) {
                val = `\t${val}`;
              }
              return `"${val.replace(/"/g, '""')}"`;
            });
            csvRows.push(row.join(','));
          });
          
          const fs = require('fs');
          const path = require('path');
          const fileName = `event_registrations_export_${Date.now()}.csv`;
          const filePath = path.join(__dirname, fileName);
          fs.writeFileSync(filePath, csvRows.join('\n'));
          console.log(`\nResults successfully exported to: ${filePath}`);
        }
      }
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    rl.close();
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB.');
  }
}

run();
