const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const VenuePresence = require('../../src/models/venuePresence');
const Entity = require('../../src/models/entity');
const User = require('../../src/models/user');
const app = require('../../src/app');
const subscriptionAuth = require('../../src/middlewares/subscriptionAuth');
const dbSetup = require('../setup');

function getToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

test('Community API Integration Tests (Refined)', async (t) => {
  t.before(async () => {
    await dbSetup.connect();
    t.mock.method(subscriptionAuth, 'gateByTierOrBooking', () => (req, res, next) => next());
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  const USER_ID = new mongoose.Types.ObjectId();
  const OTHER_USER_ID = new mongoose.Types.ObjectId();
  const VENUE_ID = new mongoose.Types.ObjectId();

  async function seedData() {
    const user = await User.create({
      _id: USER_ID,
      name: 'Test User',
      email: 'test@example.com',
      password: 'password123',
      role: 'professional',
      linkedin: 'https://linkedin.com/in/test',
      website: 'https://test.com',
      photoURL: 'https://google.com/photo.jpg',
    });

    const otherUser = await User.create({
      _id: OTHER_USER_ID,
      name: 'Other User',
      email: 'other@example.com',
      password: 'password123',
      role: 'professional',
      linkedin: 'https://linkedin.com/in/other',
      website: 'https://other.com',
      communitySettings: {
        hideMyRegularStatus: false,
      },
    });

    const venue = await Entity.create({
      _id: VENUE_ID,
      name: 'Test Venue',
      address: new mongoose.Types.ObjectId(),
      city: 'Test City',
      state: 'Test State',
      type: 'Cafe',
      location: { type: 'Point', coordinates: [0, 0] },
    });

    return { user, otherUser, venue };
  }

  await t.test('POST /api/community/check-in - honors isActive flag', async (t) => {
    const { venue } = await seedData();

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
    }));

    // 1. Check-in with isActive: false
    const res1 = await request(app)
      .post('/api/community/check-in')
      .set('Authorization', 'Bearer fake_token')
      .send({ entityId: VENUE_ID.toString(), isActive: false });

    assert.strictEqual(res1.status, 200, 'Check-in with isActive:false should succeed');
    const presence1 = await VenuePresence.findOne({ userId: USER_ID, entityId: VENUE_ID });
    assert.ok(presence1, 'Presence record should exist');
    assert.strictEqual(presence1.isActive, false);
    assert.ok(presence1.checkedOutAt);

    // 2. Check-in with isActive: true
    const res2 = await request(app)
      .post('/api/community/check-in')
      .set('Authorization', 'Bearer fake_token')
      .send({ entityId: VENUE_ID.toString(), isActive: true });

    assert.strictEqual(res2.status, 200, 'Check-in with isActive:true should succeed');
    const presence2 = await VenuePresence.findOne({
      userId: USER_ID,
      entityId: VENUE_ID,
      date: getToday(),
    });
    assert.ok(presence2, 'Presence record should exist for today');
    assert.strictEqual(presence2.isActive, true);
    assert.strictEqual(presence2.checkedOutAt, null);
  });

  await t.test('GET /api/community/venue/:venueId/people - privacy and links', async (t) => {
    const { user, otherUser, venue } = await seedData();

    // Mock USER_ID check-in for today
    await VenuePresence.create({
      userId: USER_ID,
      entityId: VENUE_ID,
      date: getToday(),
      isActive: true,
      checkedInAt: new Date(),
    });

    // Mock OTHER_USER as a regular (3 visits in 30 days)
    for (let i = 1; i <= 3; i++) {
      const pastDate = new Date(getToday());
      pastDate.setDate(pastDate.getDate() - i);
      await VenuePresence.create({
        userId: OTHER_USER_ID,
        entityId: VENUE_ID,
        date: pastDate,
        isActive: false,
        checkedInAt: new Date(pastDate),
        checkedOutAt: new Date(pastDate),
      });
    }

    // requester is someone else entirely
    const REQUESTER_ID = new mongoose.Types.ObjectId();
    await User.create({
      _id: REQUESTER_ID,
      name: 'Requester User',
      email: 'requester@example.com',
      password: 'password123',
      role: 'professional',
    });

    const Booking = require('../../src/models/booking');
    await Booking.create({
      user_id: REQUESTER_ID,
      entity_id: VENUE_ID,
      booking_status: 'CONFIRMED',
      starts_at: new Date(Date.now() - 3600000), // started 1 hour ago
      ends_at: new Date(Date.now() + 3600000),   // ends in 1 hour
      booking_type: 'Day',
      booking_name: 'Individual',
      no_of_guests: 1,
      durationType: 'hourly',
      total_price: 150,
      payment_id: new mongoose.Types.ObjectId(),
    });

    t.mock.method(jwt, 'verify', () => ({
      user_id: REQUESTER_ID.toString(),
      role: 'professional',
    }));

    // 1. Verify LinkedIn/Website are not redacted
    const res = await request(app)
      .get(`/api/community/venue/${VENUE_ID}/people`)
      .set('Authorization', 'Bearer fake_token');

    if (res.status !== 200) {
      console.error('DEBUG: GET people failed:', res.body);
    }
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data, 'Response data should be present');
    assert.ok(Array.isArray(res.body.data.hereNow), 'hereNow should be an array');

    const foundInHereNow = res.body.data.hereNow.find((u) => u._id === USER_ID.toString());
    assert.ok(foundInHereNow, 'USER_ID should be in hereNow as requester is different');
    assert.strictEqual(
      foundInHereNow.linkedin,
      'https://linkedin.com/in/test',
      'LinkedIn should be present',
    );
    assert.strictEqual(foundInHereNow.website, 'https://test.com', 'Website should be present');
    assert.strictEqual(
      foundInHereNow.photoURL,
      'https://google.com/photo.jpg',
      'photoURL should be present',
    );

    // 2. Verify regulars filter (otherUser should be there)
    assert.ok(Array.isArray(res.body.data.regulars), 'regulars should be an array');
    const foundInRegulars = res.body.data.regulars.find((u) => u._id === OTHER_USER_ID.toString());
    assert.ok(foundInRegulars, 'OTHER_USER_ID should be in regulars');
    assert.strictEqual(foundInRegulars.visitCount, 3);

    // 3. Opt out otherUser globally
    await User.findByIdAndUpdate(OTHER_USER_ID, { 'communitySettings.hideMyRegularStatus': true });

    const resOptOut = await request(app)
      .get(`/api/community/venue/${VENUE_ID}/people`)
      .set('Authorization', 'Bearer fake_token');

    assert.strictEqual(resOptOut.status, 200);
    const regularFiltered = resOptOut.body.data.regulars.find(
      (u) => u._id === OTHER_USER_ID.toString(),
    );
    assert.ok(!regularFiltered, 'User should be filtered from regulars after global opt-out');
  });
});
