
const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const connectDB = require('../../src/database/db');
const Address = require('../../src/models/address');

async function checkAddress() {
  try {
    await connectDB();
    console.log('Connected to DB');

    const pincode = "53434";
    const address = await Address.findOne({ pincode: pincode });

    if (address) {
      console.log(`Found address for pincode ${pincode}:`, address._id);
    } else {
      console.log(`No address found for pincode ${pincode}`);
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
  }
}

checkAddress();
