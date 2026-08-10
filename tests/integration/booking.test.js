const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Booking = require('../../src/models/booking');
const CreditPoint = require('../../src/models/creditpoint');
const Entity = require('../../src/models/entity');
const Table = require('../../src/models/tables');
const User = require('../../src/models/user');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Booking API Integration Tests (In-Memory DB)', async (t) => {
  logger.level = 'error';

  // Global setup for the test suite
  t.before(async () => {
    await dbSetup.connect();
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  const USER_ID = new mongoose.Types.ObjectId();
  const ENTITY_ID = new mongoose.Types.ObjectId();
  const TABLE_ID = new mongoose.Types.ObjectId();

  // Helper to seed database per test
  async function seedDatabase(role = 'professional') {
    const user = await User.create({
      _id: USER_ID,
      name: 'Test Prof',
      email: 'prof@example.com',
      password: 'hashedTestPswd123',
      role: role === 'entity' ? 'entity_manager' : role,
      mobileNo: '9876543210',
    });

    const entity = await Entity.create({
      _id: ENTITY_ID,
      name: 'Biz Center',
      allowIndividualBooking: true,
      address: new mongoose.Types.ObjectId(),
      city: 'Metro',
      state: 'State',
      type: 'Cafe',
      walletBalance: 0,
      location: { type: 'Point', coordinates: [77.123, 28.456] },
      weeklyAvailability: {
        Monday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Tuesday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Wednesday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Thursday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Friday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Saturday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
        Sunday: { shifts: [{ open: '00:00', close: '23:59' }], status: 'Open' },
      },
    });

    const table = await Table.create({
      _id: TABLE_ID,
      entity: ENTITY_ID,
      occupancy: 4,
      isAvailable: true,
      table_no: 'T1',
    });

    return { user, entity, table };
  }

  await t.test('POST /api/bookings - successful booking creation', async (t) => {
    await seedDatabase('professional');

    // Keep JWT mock to bypass auth boundary easily without needing secrets
    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

    const startsAt = new Date(Date.now() + 86400000); // Tomorrow
    const endsAt = new Date(Date.now() + 86400000 + 2 * 3600000);   // Tomorrow + 2 hours

    const response = await request(app)
      .post('/api/bookings')
      .set('Authorization', 'Bearer fake_token')
      .send({
        user_id: USER_ID.toString(),
        entity_id: ENTITY_ID.toString(),
        booking_type: 'Day',
        booking_name: 'Individual',
        durationType: 'hourly',
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        table_no: [TABLE_ID.toString()],
        no_of_guests: 2,
        payment_id: 'pay_1234567890abcd',
        total_price: 150,
      });

    if (response.status !== 201) console.error('POST /api/bookings error:', response.body);

    assert.strictEqual(response.status, 201, `Expected 201, got ${response.status}`);
    assert.strictEqual(response.body.success, true);
    assert.ok(response.body.data._id);

    // Verify it actually saved to the database
    const savedBooking = await Booking.findById(response.body.data._id);
    assert.ok(savedBooking);
    assert.strictEqual(savedBooking.entity_id.toString(), ENTITY_ID.toString());
  });

  await t.test('POST /api/bookings - blocked for entities', async (t) => {
    await seedDatabase('entity'); // Seeding user as 'entity_manager' inside seedDatabase

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'entity_manager',
      isOtpAuth: false,
    }));

    const startsAt = new Date(Date.now() + 86400000);
    const endsAt = new Date(Date.now() + 86400000 + 2 * 3600000);

    const response = await request(app)
      .post('/api/bookings')
      .set('Authorization', 'Bearer fake_token')
      .send({
        user_id: USER_ID.toString(),
        entity_id: ENTITY_ID.toString(),
        booking_type: 'Day',
        booking_name: 'Individual',
        durationType: 'hourly',
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        table_no: [TABLE_ID.toString()],
        no_of_guests: 2,
        payment_id: 'pay_1234567890abcd',
        total_price: 150,
      })
      .expect(403);

    assert.ok(response.body.message.toLowerCase().includes('only professionals'));
  });

  await t.test('GET /api/bookings - retrieves filtered lists', async (t) => {
    await seedDatabase('entity_manager');

    // Create a confirmed booking to test retrieval
    await Booking.create({
      user_id: USER_ID,
      entity_id: ENTITY_ID,
      booking_type: 'Day',
      booking_name: 'Individual',
      durationType: 'hourly',
      starts_at: new Date(),
      ends_at: new Date(Date.now() + 3600000),
      table_no: [TABLE_ID],
      no_of_guests: 1,
      booking_status: 'CONFIRMED',
      total_price: 150,
      payment_id: 'pay_mock',
    });

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'entity_manager',
      entity_id: ENTITY_ID.toString(),
      isOtpAuth: false,
    }));

    const response = await request(app)
      .get('/api/bookings?status=CONFIRMED')
      .set('Authorization', 'Bearer fake_token')
      .expect(200);

    assert.strictEqual(response.body.success, true);
    assert.ok(Array.isArray(response.body.data));
    assert.strictEqual(response.body.data.length, 1);
  });

  await t.test('POST /api/bookings - successful booking with wallet money', async (t) => {
    await seedDatabase('professional');

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

    // Seed some wallet money
    await CreditPoint.create({
      userId: USER_ID,
      points: 100,
      amount: 100,
      status: 'ACTIVE',
      expiryDate: new Date(Date.now() + 86400000), // tomorrow
    });

    const startsAt = new Date(Date.now() + 86400000);
    const endsAt = new Date(Date.now() + 86400000 + 2 * 3600000);

    const response = await request(app)
      .post('/api/bookings')
      .set('Authorization', 'Bearer fake_token')
      .send({
        user_id: USER_ID.toString(),
        entity_id: ENTITY_ID.toString(),
        booking_type: 'Day',
        booking_name: 'Individual',
        durationType: 'hourly',
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        table_no: [TABLE_ID.toString()],
        no_of_guests: 1,
        payment_id: 'pay_1234567890abcd',
        total_price: 150,
        points_redeemed: 100
      });

    if (response.status !== 201) console.error('POST /api/bookings (wallet) error:', response.body);
    
    assert.strictEqual(response.status, 201);
    
    // Verify wallet deduction via FIFO helper
    const negativePoints = await CreditPoint.findOne({ userId: USER_ID, points: -100 });
    assert.ok(negativePoints, 'Negative credit point log should exist');
    assert.strictEqual(negativePoints.status, 'REDEEMED', 'Negative log should be marked as REDEEMED immediately');
    
    // Verify the original point was properly deducted
    const positivePoints = await CreditPoint.findOne({ userId: USER_ID, points: 100 });
    assert.strictEqual(positivePoints.redeemedPoints, 100);
    assert.strictEqual(positivePoints.status, 'REDEEMED');
  });

  await t.test('POST /api/bookings - bypasses Razorpay validation when wallet covers 100% cost', async (t) => {
    await seedDatabase('professional');

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

    await CreditPoint.create({
      userId: USER_ID,
      points: 298,
      amount: 298,
      status: 'ACTIVE',
      expiryDate: new Date(Date.now() + 86400000),
    });

    const startsAt = new Date(Date.now() + 86400000);
    const endsAt = new Date(Date.now() + 86400000 + 2 * 3600000);

    const response = await request(app)
      .post('/api/bookings')
      .set('Authorization', 'Bearer fake_token')
      .send({
        user_id: USER_ID.toString(),
        entity_id: ENTITY_ID.toString(),
        booking_type: 'Day',
        booking_name: 'Individual',
        durationType: 'hourly',
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        table_no: [TABLE_ID.toString()],
        no_of_guests: 1,
        // Since Mongoose requires payment_id, we send a dummy one that bypassed Razorpay validation
        payment_id: 'WALLET_PAID_100PERCENT',
        total_price: 298,
        points_redeemed: 298
      });

    if (response.status !== 201) console.error('POST /api/bookings (100% wallet) error:', response.body);
    assert.strictEqual(response.status, 201);
  });

  await t.test('PUT /api/bookings/:bookingId/cancel - refunds points and extends expiry by 3 days if expired', async (t) => {
    await seedDatabase('professional');

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

    // Seed points that expired 'yesterday' but we pretend were already spent
    const expiredPoint = await CreditPoint.create({
      userId: USER_ID,
      points: 100,
      amount: 100,
      status: 'REDEEMED',
      redeemedPoints: 100,
      expiryDate: new Date(Date.now() - 86400000), // expired 1 day ago
      redemptions: [] // will push below
    });

    // Create a confirmed booking to cancel
    const booking = await Booking.create({
      user_id: USER_ID,
      entity_id: ENTITY_ID,
      booking_type: 'Day',
      booking_name: 'Individual',
      durationType: 'hourly',
      starts_at: new Date(Date.now() + 86400000), // starts tomorrow
      ends_at: new Date(Date.now() + 90000000),
      table_no: [TABLE_ID],
      no_of_guests: 1,
      booking_status: 'CONFIRMED',
      total_price: 150,
      points_redeemed: 100,
      payment_id: 'pay_1234567890abcd',
    });

    // Add redemption reference to the expired point
    expiredPoint.redemptions.push({
      bookingId: booking._id,
      points: 100,
      amount: 100,
      redeemedAt: new Date(Date.now() - 172800000) // 2 days ago
    });
    await expiredPoint.save();

    const response = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });

    if (response.status !== 200) console.error('PUT /api/bookings/:id/cancel error:', response.body);
    assert.strictEqual(response.status, 200);

    const refundedPoint = await CreditPoint.findById(expiredPoint._id);
    assert.strictEqual(refundedPoint.status, 'ACTIVE');
    assert.strictEqual(refundedPoint.redeemedPoints, 0);
    assert.strictEqual(refundedPoint.redemptions.length, 0);
    
    // Ensure expiry date was extended (should be > now)
    assert.ok(refundedPoint.expiryDate > new Date());
    // Should contain remarks
    assert.ok(refundedPoint.remarks.includes('Expiry extended by 3 days'));
  });

  // ─── Refund amount correctness ──────────────────────────────────────────────
  //
  // Regression net for the reported bug: a ₹149 booking cancelled 24h+ early is a 100%
  // refund but paid out only ₹100, because CREDIT_REFUND_TIERS mapped the *amount paid* to
  // a flat credit figure and ignored refundPercentage entirely. Credits must now equal
  // paidAmount x refundPercentage, the same figure the payment_method branch refunds.

  const mockProfessional = (t, userId = USER_ID) =>
    t.mock.method(jwt, 'verify', () => ({
      user_id: userId.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

  // hoursFromNow -> a CONFIRMED booking starting that far out
  async function seedCancellableBooking({ totalPrice, hoursFromNow, pointsRedeemed = 0 }) {
    return Booking.create({
      user_id: USER_ID,
      entity_id: ENTITY_ID,
      booking_type: 'Day',
      booking_name: 'Individual',
      durationType: 'hourly',
      starts_at: new Date(Date.now() + hoursFromNow * 3600000),
      ends_at: new Date(Date.now() + (hoursFromNow + 2) * 3600000),
      table_no: [TABLE_ID],
      no_of_guests: 1,
      booking_status: 'CONFIRMED',
      total_price: totalPrice,
      points_redeemed: pointsRedeemed,
      payment_id: 'pay_1234567890abcd',
    });
  }

  const refundCredits = (bookingId) =>
    CreditPoint.find({ sourceId: bookingId, source: 'CANCELLATION_REFUND' });

  await t.test('cancel 24h+ before start refunds 100% of the paid amount as credits', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    // The exact reported case: ₹149, cancelled 25 hours out.
    const booking = await seedCancellableBooking({ totalPrice: 149, hoursFromNow: 25 });

    const response = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });

    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.body.refund.percentage, 100);
    assert.strictEqual(response.body.refund.amount, 149, 'response must quote the full ₹149');

    const saved = await Booking.findById(booking._id);
    assert.strictEqual(saved.refund_amount, 149, 'booking.refund_amount must not be clipped to 100');
    assert.strictEqual(saved.refund_status, 'processed');

    const credits = await refundCredits(booking._id);
    assert.strictEqual(credits.length, 1);
    assert.strictEqual(credits[0].points, 149, 'credited points must match the policy refund');
    assert.strictEqual(credits[0].amount, 149);
    assert.strictEqual(credits[0].status, 'ACTIVE');

    // Expiry stays on the 7-day CreditPoint default — deliberately unchanged by this fix.
    const daysToExpiry = (credits[0].expiryDate - Date.now()) / 86400000;
    assert.ok(daysToExpiry > 6 && daysToExpiry <= 7, `expected ~7 days, got ${daysToExpiry}`);
  });

  await t.test('cancel inside the 25% tier does not over-refund', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    // The other direction the flat table hid: ₹1000 cancelled 3h out is a ₹250
    // entitlement, but the old ₹500-1000 tier paid ₹300.
    const booking = await seedCancellableBooking({ totalPrice: 1000, hoursFromNow: 3 });

    const response = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });

    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.body.refund.percentage, 25);
    assert.strictEqual(response.body.refund.amount, 250);

    const credits = await refundCredits(booking._id);
    assert.strictEqual(credits.length, 1);
    assert.strictEqual(credits[0].points, 250, 'must be 250, not the old flat 300');
  });

  await t.test('cancel inside the 0% tier refunds nothing', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    const booking = await seedCancellableBooking({ totalPrice: 500, hoursFromNow: 1 });

    const response = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });

    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.body.refund.amount, 0);

    const saved = await Booking.findById(booking._id);
    assert.strictEqual(saved.refund_amount, 0);
    assert.strictEqual(saved.refund_type, 'none');
    assert.strictEqual(saved.refund_status, 'none');

    assert.strictEqual((await refundCredits(booking._id)).length, 0);
  });

  await t.test('cancelling twice does not mint a second refund', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    const booking = await seedCancellableBooking({ totalPrice: 149, hoursFromNow: 25 });

    const first = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });
    assert.strictEqual(first.status, 200);

    const second = await request(app)
      .put(`/api/cancel/${booking._id}`)
      .set('Authorization', 'Bearer fake_token')
      .send({ refund_type: 'credits' });
    assert.notStrictEqual(second.status, 200, 'second cancel must be rejected');

    const credits = await refundCredits(booking._id);
    assert.strictEqual(credits.length, 1, 'double-refund guard failed');
  });

  // ─── update-status must not be a refund-free cancellation route ─────────────

  await t.test('update-status cannot cancel a booking', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    const booking = await seedCancellableBooking({ totalPrice: 149, hoursFromNow: 25 });

    const response = await request(app)
      .put(`/api/bookings/${booking._id}/update-status`)
      .set('Authorization', 'Bearer fake_token')
      .send({ status: 'CANCELLED' });

    assert.strictEqual(response.status, 400);
    assert.match(response.body.message, /\/api\/cancel/);

    const saved = await Booking.findById(booking._id);
    assert.strictEqual(saved.booking_status, 'CONFIRMED', 'booking must be untouched');
    assert.strictEqual((await refundCredits(booking._id)).length, 0);
  });

  await t.test('update-status rejects a booking the caller does not own', async (t) => {
    await seedDatabase('professional');

    const booking = await seedCancellableBooking({ totalPrice: 149, hoursFromNow: 25 });

    // A different authenticated professional guessing the booking id.
    const stranger = new mongoose.Types.ObjectId();
    mockProfessional(t, stranger);

    const response = await request(app)
      .put(`/api/bookings/${booking._id}/update-status`)
      .set('Authorization', 'Bearer fake_token')
      .send({ status: 'COMPLETED' });

    assert.strictEqual(response.status, 404, 'must not leak or mutate a stranger booking');

    const saved = await Booking.findById(booking._id);
    assert.strictEqual(saved.booking_status, 'CONFIRMED');
  });

  await t.test('update-status still lets the owner complete their booking', async (t) => {
    await seedDatabase('professional');
    mockProfessional(t);

    const booking = await seedCancellableBooking({ totalPrice: 149, hoursFromNow: 25 });

    const response = await request(app)
      .put(`/api/bookings/${booking._id}/update-status`)
      .set('Authorization', 'Bearer fake_token')
      .send({ status: 'COMPLETED' });

    assert.strictEqual(response.status, 200, `expected 200, got ${response.status}`);

    const saved = await Booking.findById(booking._id);
    assert.strictEqual(saved.booking_status, 'COMPLETED');
  });
});
