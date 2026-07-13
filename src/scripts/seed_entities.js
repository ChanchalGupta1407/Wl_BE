#!/usr/bin/env node
/**
 * WorkLeisure Entity Seed Script
 *
 * Generates N realistic fake entities directly in MongoDB with all required
 * relationships (Address, User owner, Tables). Matches production data shape.
 *
 * Usage:
 *   node src/scripts/seed_entities.js --count 20                    # 20 entities, default 70/30 active/completed
 *   node src/scripts/seed_entities.js --count 20 --active 15 --completed 5
 *   node src/scripts/seed_entities.js --cleanup                     # Remove all seeded entities
 *   node src/scripts/seed_entities.js --dry-run --count 5           # Preview without writing
 *
 * Seeded entities are tagged with email pattern: manyusaxena16+seed<N>@gmail.com
 */

require('dotenv').config();
const mongoose = require('mongoose');

// ─── Models ──────────────────────────────────────────────────────────────────
const Entity = require('../models/entity');
const Address = require('../models/address');
const User = require('../models/user');
const Table = require('../models/tables');
const MasterData = require('../models/masterData');

// ─── Seed Email Pattern ──────────────────────────────────────────────────────
const SEED_EMAIL_PREFIX = 'manyusaxena16+seed';
const SEED_EMAIL_SUFFIX = '@gmail.com';
const makeSeedEmail = (n) => `${SEED_EMAIL_PREFIX}${n}${SEED_EMAIL_SUFFIX}`;
const SEED_EMAIL_REGEX = /^manyusaxena16\+seed\d+@gmail\.com$/;

// ─── Data Pools ──────────────────────────────────────────────────────────────

const ENTITY_NAME_PARTS = {
  prefixes: [
    'The',
    'Pink',
    'Urban',
    'Royal',
    'Golden',
    'Little',
    'Blue',
    'Nomad',
    'Pixel',
    'Global',
    'Native',
    'Hidden',
    'Rustic',
    'Modern',
    'Social',
    'Cosmic',
    'Aura',
    'Zen',
    'Prime',
    'Metro',
  ],
  descriptors: [
    'Daily',
    'Coffee',
    'Brew',
    'Work',
    'Desk',
    'Sip',
    'Byte',
    'Bean',
    'Grind',
    'Hive',
    'Corner',
    'Terminal',
    'Study',
    'Craft',
    'Bridge',
    'Flow',
    'Pulse',
    'Sync',
    'Link',
    'Focus',
  ],
  suffixes: [
    'Cafe',
    'Lounge',
    'Hub',
    'Station',
    'Lab',
    'Cup',
    'House',
    'Nest',
    'Table',
    'Circuit',
    'Garden',
    'Studio',
    'Library',
    'Loft',
    'Commons',
    'Depot',
    'Spot',
    'Point',
    'Zone',
    'Nook',
  ],
};

const STREETS = [
  'C-72, Sarojini Marg, C-Scheme',
  'Plot 15, Tonk Road, Lalkothi',
  'F-12, Mahesh Nagar, Gopalpura Bypass',
  '28, MI Road, near GPO',
  'Giridhar Marg, Malviya Nagar',
  'Nursery Circle, Vaishali Nagar',
  'Ridhi Sidhi Circle, Gopalpura',
  'Near World Trade Park, JLN Marg',
  'D-145, Bapu Nagar',
  'Sansthan Path, Jhalana Gram',
  'Near Ganpati Plaza, MI Road',
  'Ajmer Road, Sodala',
  'Sirsi Road, Near Durgapura Station',
  'JLN Marg, Near Birla Mandir',
  'Central Park, Pratap Nagar',
  'Jagatpura Road, Near Akshay Patra',
  'Mansarovar, Near Fun Republic',
  'Shipra Path, Mansarovar',
  'Bhawani Singh Road, Rambagh',
  'Tilak Nagar, Near Railway Station',
];

// Real S3 image URLs from production (these already work)
const IMAGE_POOLS = [
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1777031999363-1avc8'],
  [
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1776942774674-qwt36m',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1776942784802-01z8t9',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1776942795171-5qmafi',
  ],
  [
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1773071442844-lhqed',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1773071467423-avc24',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1773071474463-2ck7ma',
  ],
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1766059570530-xbopla'],
  [
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765957146228-au5v8',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765957158677-o2xbw',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765957167090-rhqu2',
  ],
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765887643215-9ylxf9s'],
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765809092371-aae7kt'],
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765615430750-n9pta9'],
  [
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765606954696-z99xxj',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765606969381-vbhogj',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765606988599-anplrh',
    'https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765607010480-dhmlpm',
  ],
  ['https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/uploads/1765979395341-uwchie'],
  // [
  //   'https://images.pexels.com/photos/312418/pexels-photo-312418.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/683039/pexels-photo-683039.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/1307698/pexels-photo-1307698.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/851555/pexels-photo-851555.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/302899/pexels-photo-302899.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/3183150/pexels-photo-3183150.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/3183132/pexels-photo-3183132.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/1181675/pexels-photo-1181675.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/1181467/pexels-photo-1181467.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/3184311/pexels-photo-3184311.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/1072936/pexels-photo-1072936.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/3184291/pexels-photo-3184291.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/1181406/pexels-photo-1181406.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/3184325/pexels-photo-3184325.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/3184287/pexels-photo-3184287.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/1181671/pexels-photo-1181671.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/1267320/pexels-photo-1267320.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/205961/pexels-photo-205961.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/736230/pexels-photo-736230.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
  // [
  //   'https://images.pexels.com/photos/2551694/pexels-photo-2551694.jpeg?auto=compress&cs=tinysrgb&w=800',
  //   'https://images.pexels.com/photos/1181671/pexels-photo-1181671.jpeg?auto=compress&cs=tinysrgb&w=800',
  // ],
];

// Jaipur area bounding box for random coords
// lat: 26.82 — 26.95, lng: 75.72 — 75.85
const JAIPUR_BOUNDS = { latMin: 26.82, latMax: 26.95, lngMin: 75.72, lngMax: 75.85 };

const SCHEDULE_VARIANTS = [
  // Cafe hours
  {
    weekday: { open: '09:00', close: '21:00' },
    weekend: { open: '10:00', close: '18:00' },
    weekendOpen: true,
  },
  // Late night
  {
    weekday: { open: '12:00', close: '23:59' },
    weekend: { open: '12:00', close: '23:59' },
    weekendOpen: true,
  },
  // Standard office
  {
    weekday: { open: '09:00', close: '18:00' },
    weekend: { open: '09:00', close: '18:00' },
    weekendOpen: false,
  },
  // Early bird
  {
    weekday: { open: '07:00', close: '19:00' },
    weekend: { open: '08:00', close: '15:00' },
    weekendOpen: true,
  },
  // All day
  {
    weekday: { open: '08:00', close: '22:00' },
    weekend: { open: '10:00', close: '20:00' },
    weekendOpen: true,
  },
  // Lounge hours
  {
    weekday: { open: '11:30', close: '23:30' },
    weekend: { open: '11:30', close: '23:30' },
    weekendOpen: true,
  },
];

const OWNER_NAME_PARTS = {
  first: [
    'Rahul',
    'Priya',
    'Arjun',
    'Sneha',
    'Vikram',
    'Ananya',
    'Rohan',
    'Kavita',
    'Siddharth',
    'Nisha',
    'Amit',
    'Pooja',
    'Karthik',
    'Ritu',
    'Manish',
    'Deepa',
    'Rajesh',
    'Simran',
    'Aditya',
    'Meera',
    'Nikhil',
    'Pallavi',
    'Harsh',
    'Swati',
    'Gaurav',
    'Divya',
    'Tarun',
    'Namita',
    'Varun',
    'Isha',
  ],
  last: [
    'Sharma',
    'Gupta',
    'Patel',
    'Agarwal',
    'Singh',
    'Verma',
    'Jain',
    'Mehta',
    'Kumar',
    'Reddy',
    'Saxena',
    'Deshmukh',
    'Nair',
    'Bhatt',
    'Tiwari',
    'Mishra',
    'Khanna',
    'Kaur',
    'Rathore',
    'Iyer',
    'Yadav',
    'Joshi',
    'Chauhan',
    'Pandey',
    'Malhotra',
    'Soni',
    'Bhardwaj',
    'Kapoor',
    'Tandon',
    'Rawat',
  ],
};

const PRICES_PER_HOUR = [49];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function rand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min, max, decimals = 6) {
  return parseFloat((Math.random() * (max - min) + min).toFixed(decimals));
}

function pickN(arr, min, max) {
  const n = randInt(min, max);
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(n, arr.length));
}

function generateEntityName(index) {
  const { prefixes, descriptors, suffixes } = ENTITY_NAME_PARTS;
  const p = prefixes[index % prefixes.length];
  const d = descriptors[(index + 7) % descriptors.length];
  const s = suffixes[(index + 13) % suffixes.length];

  const roll = index % 4;
  if (roll === 0) return `${p} ${d} ${s}`;
  if (roll === 1) return `${d} ${s}`;
  if (roll === 2) return `${p} ${d}`;
  return `${p} ${s}`;
}

function generateOwnerName(index) {
  const { first, last } = OWNER_NAME_PARTS;
  const f = first[index % first.length];
  const l = last[(index + 11) % last.length];
  return `${f} ${l}`;
}

function buildWeeklyAvailability(variant) {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const schedule = {};
  for (const day of days) {
    const isWeekend = day === 'Saturday' || day === 'Sunday';
    const hours = isWeekend ? variant.weekend : variant.weekday;
    schedule[day] = {
      status: isWeekend && !variant.weekendOpen ? 'Closed' : 'Open',
      shifts: [{ open: hours.open, close: hours.close }],
    };
  }
  return schedule;
}

// ─── Core Seed Logic ─────────────────────────────────────────────────────────

async function fetchMasterData() {
  const amenities = await MasterData.find({ type: 'Amenity' }).lean();
  const spaceTypes = await MasterData.find({ type: 'SpaceType' }).lean();

  if (amenities.length === 0) {
    console.error('❌ No Amenity MasterData found in DB. Please seed MasterData first.');
    process.exit(1);
  }
  if (spaceTypes.length === 0) {
    console.error('❌ No SpaceType MasterData found in DB. Please seed MasterData first.');
    process.exit(1);
  }

  console.log(
    `  📦 Found ${amenities.length} amenities, ${spaceTypes.length} space types in MasterData`,
  );
  return { amenities, spaceTypes };
}

async function createSingleEntity(index, { amenities, spaceTypes, isActive, dryRun }) {
  const seedEmail = makeSeedEmail(index);
  const name = generateEntityName(index);

  const lat = randFloat(JAIPUR_BOUNDS.latMin, JAIPUR_BOUNDS.latMax);
  const lng = randFloat(JAIPUR_BOUNDS.lngMin, JAIPUR_BOUNDS.lngMax);
  const street = rand(STREETS);
  const schedule = rand(SCHEDULE_VARIANTS);
  const images = rand(IMAGE_POOLS);
  const pricePerHour = rand(PRICES_PER_HOUR);
  const ownerName = generateOwnerName(index);
  const tableCount = randInt(3, 8);

  // Pick amenities & spacetypes
  const selectedAmenities = pickN(amenities, 5, Math.min(10, amenities.length)).map((a) => ({
    amenity: a._id,
    status: 'Approved',
    isVerified: Math.random() > 0.3,
    imageUrl: null,
    verificationResult: null,
  }));

  const selectedSpaceTypes = pickN(spaceTypes, 2, Math.min(5, spaceTypes.length)).map((s) => ({
    spacetype: s._id,
    status: 'Approved',
    imageUrl: null,
    isVerified: Math.random() > 0.3,
    verificationResult: null,
  }));

  if (dryRun) {
    return {
      name,
      email: seedEmail,
      owner: ownerName,
      status: isActive ? 'Active' : 'Completed',
      tables: tableCount,
      amenities: selectedAmenities.length,
      spaceTypes: selectedSpaceTypes.length,
      pricePerHour,
      location: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    };
  }

  // 1. Create Address
  const address = await Address.create({
    street,
    city: 'Jaipur',
    state: 'Rajasthan',
    pincode: `30${randInt(2001, 2030)}`,
    country: 'India',
  });

  // 2. Create Owner User
  const user = await User.create({
    name: ownerName,
    email: seedEmail,
    password: '$2a$10$seedscripthashplaceholder000000000000000000000000',
    role: 'entity_manager',
    isVerified: true,
    isNewUser: false,
  });

  // 3. Create Entity (without tables first, to get the _id)
  const entity = await Entity.create({
    name,
    address: address._id,
    email: seedEmail,
    contact_no: `+91${randInt(7000000000, 9999999999)}`,
    status: isActive ? 'Open' : 'Closed',
    activity_status: isActive ? 'Active' : 'Deactive',
    audit_status: 'Approved',
    owner: user._id,
    walletBalance: 0,
    pricePerHour,
    pricePerDay: pricePerHour * 6,
    allowEventHosting: Math.random() > 0.3,
    images,
    optimizedImages: [],
    amenities: selectedAmenities,
    spacetypes: selectedSpaceTypes,
    weeklyAvailability: buildWeeklyAvailability(schedule),
    location: {
      type: 'Point',
      coordinates: [lng, lat], // GeoJSON: [longitude, latitude]
    },
    keyHighlights: [],
    feedback: [],
    tables: [],
    bookings: [],
    customers: [],
  });

  // 4. Create Tables
  const tableIds = [];
  for (let t = 1; t <= tableCount; t++) {
    const table = await Table.create({
      table_no: `A${t}`,
      occupancy: rand([2, 2, 4, 4, 4, 6, 8]),
      isAvailable: true,
      entity: entity._id,
    });
    tableIds.push(table._id);
  }

  // 5. Link tables back to entity, and user to entity
  entity.tables = tableIds;
  await entity.save();

  user.entity_id = entity._id;
  await user.save();

  return { _id: entity._id, name, email: seedEmail, status: isActive ? 'Active' : 'Completed' };
}

// ─── Cleanup ─────────────────────────────────────────────────────────────────

async function cleanup() {
  console.log('\n🧹 Cleaning up seeded entities...\n');

  // Find all seeded users by email pattern
  const seededUsers = await User.find({ email: SEED_EMAIL_REGEX }).lean();
  const seededEntityIds = seededUsers.map((u) => u.entity_id).filter(Boolean);
  const seededUserIds = seededUsers.map((u) => u._id);

  if (seededUsers.length === 0) {
    console.log('  No seeded entities found. Nothing to clean up.');
    return;
  }

  // Find entities to get address refs
  const seededEntities = await Entity.find({ _id: { $in: seededEntityIds } })
    .setOptions({ _includeDeleted: true })
    .lean();
  const addressIds = seededEntities.map((e) => e.address).filter(Boolean);

  // Delete in reverse dependency order
  const tableResult = await Table.deleteMany({ entity: { $in: seededEntityIds } });
  const entityResult = await Entity.deleteMany({ _id: { $in: seededEntityIds } });
  const addressResult = await Address.deleteMany({ _id: { $in: addressIds } });
  const userResult = await User.deleteMany({ _id: { $in: seededUserIds } });

  console.log(`  ✅ Deleted ${entityResult.deletedCount} entities`);
  console.log(`  ✅ Deleted ${tableResult.deletedCount} tables`);
  console.log(`  ✅ Deleted ${addressResult.deletedCount} addresses`);
  console.log(`  ✅ Deleted ${userResult.deletedCount} users`);
  console.log('\n  🧹 Cleanup complete.\n');
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {
    count: 20,
    active: null,
    completed: null,
    cleanup: false,
    dryRun: false,
  };

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--count':
        parsed.count = parseInt(args[++i], 10);
        break;
      case '--active':
        parsed.active = parseInt(args[++i], 10);
        break;
      case '--completed':
        parsed.completed = parseInt(args[++i], 10);
        break;
      case '--cleanup':
        parsed.cleanup = true;
        break;
      case '--dry-run':
        parsed.dryRun = true;
        break;
      case '--help':
      case '-h':
        console.log(`
WorkLeisure Entity Seed Script

Usage:
  node src/scripts/seed_entities.js [options]

Options:
  --count <N>       Total entities to create (default: 20)
  --active <N>      Number of Active entities (default: 70% of count)
  --completed <N>   Number of Completed/Inactive entities (default: 30% of count)
  --cleanup         Remove all previously seeded entities
  --dry-run         Preview what would be created without writing to DB
  -h, --help        Show this help

Examples:
  node src/scripts/seed_entities.js --count 20
  node src/scripts/seed_entities.js --count 50 --active 35 --completed 15
  node src/scripts/seed_entities.js --cleanup
  node src/scripts/seed_entities.js --dry-run --count 5
`);
        process.exit(0);
    }
  }

  // Default 70/30 split
  if (parsed.active === null && parsed.completed === null) {
    parsed.active = Math.round(parsed.count * 0.9);
    parsed.completed = parsed.count - parsed.active;
  } else if (parsed.active !== null && parsed.completed === null) {
    parsed.completed = parsed.count - parsed.active;
  } else if (parsed.active === null && parsed.completed !== null) {
    parsed.active = parsed.count - parsed.completed;
  }

  // Validate
  if (parsed.active + parsed.completed !== parsed.count) {
    console.error(
      `❌ --active (${parsed.active}) + --completed (${parsed.completed}) must equal --count (${parsed.count})`,
    );
    process.exit(1);
  }

  return parsed;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const config = parseArgs();

  // Connect to DB
  const dbUrl = process.env.DB_URL;
  if (!dbUrl) {
    console.error('❌ DB_URL not set in .env');
    process.exit(1);
  }

  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║          WorkLeisure Entity Seed Script                 ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`  DB: ${dbUrl.replace(/\/\/.*:.*@/, '//***:***@')}`);

  await mongoose.connect(dbUrl);
  console.log('  ✅ MongoDB connected\n');

  if (config.cleanup) {
    await cleanup();
    await mongoose.disconnect();
    return;
  }

  console.log(
    `  📊 Plan: ${config.count} entities (${config.active} active, ${config.completed} completed)`,
  );
  if (config.dryRun) console.log('  ⚠️  DRY RUN — no data will be written\n');

  // Check for existing seeded data
  const existingCount = await User.countDocuments({ email: SEED_EMAIL_REGEX });
  if (existingCount > 0) {
    console.log(
      `  ⚠️  Found ${existingCount} existing seeded entities. Run --cleanup first to avoid duplicates.`,
    );
    console.log('     Continuing will create additional entities with higher index numbers.\n');
  }

  const startIndex = existingCount; // Offset to avoid email collisions
  const masterData = await fetchMasterData();

  const results = [];
  const startTime = Date.now();

  for (let i = 0; i < config.count; i++) {
    const isActive = i < config.active;
    const index = startIndex + i;

    try {
      const result = await createSingleEntity(index, {
        amenities: masterData.amenities,
        spaceTypes: masterData.spaceTypes,
        isActive,
        dryRun: config.dryRun,
      });
      results.push(result);

      const statusIcon = isActive ? '🟢' : '🔴';
      const statusText = isActive ? 'Active' : 'Completed';
      const idText = config.dryRun ? '' : ` (${result._id})`;
      console.log(
        `  ${statusIcon} [${i + 1}/${config.count}] ${result.name} — ${statusText}${idText}`,
      );
    } catch (err) {
      console.error(`  ❌ [${i + 1}/${config.count}] Failed: ${err.message}`);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

  // Summary
  console.log('\n' + '─'.repeat(58));
  console.log(
    `  ✅ ${config.dryRun ? 'Would create' : 'Created'} ${results.length}/${config.count} entities in ${elapsed}s`,
  );
  console.log(`     🟢 Active: ${config.active}  |  🔴 Completed: ${config.completed}`);

  if (!config.dryRun) {
    const totalTables = await Table.countDocuments({
      entity: { $in: results.map((r) => r._id) },
    });
    console.log(`     📋 Tables created: ${totalTables}`);
    console.log(
      `     📧 Email pattern: manyusaxena16+seed${startIndex}..${startIndex + config.count - 1}@gmail.com`,
    );
  }

  console.log('─'.repeat(58) + '\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('\n💥 Fatal error:', err);
  mongoose.disconnect().finally(() => process.exit(1));
});
