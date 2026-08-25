const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Booking = require('../src/models/booking');
const Entity = require('../src/models/entity');
const Table = require('../src/models/tables');
const User = require('../src/models/user');
const Notification = require('../src/models/notification');
const { callWaiter } = require('../src/controllers/booking');
const dbSetup = require('./setup');

const createMockRes = (resolve) => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.responseData = data;
    if (resolve) resolve({ ...data, statusCode: res.statusCode });
    return res;
  };
  return res;
};

/** Invoke the controller and resolve with the response body + status. */
const call = (bookingId, userId) =>
  new Promise((resolve) =>
    callWaiter(
      { params: { bookingId: bookingId.toString() }, user: { user_id: userId.toString() } },
      createMockRes(resolve),
      // asyncErrorHandler routes throws here; surface them as a 500 so a regression of the
      // original ReferenceError fails the assertion instead of hanging the test.
      (err) => resolve({ success: false, statusCode: 500, message: err.message }),
    ),
  );

const USER_ID = new mongoose.Types.ObjectId();
const OWNER_ID = new mongoose.Types.ObjectId();
const ENTITY_ID = new mongoose.Types.ObjectId();
const ORPHAN_ENTITY_ID = new mongoose.Types.ObjectId();
const TABLE_ID = new mongoose.Types.ObjectId();

const seed = async () => {
  // `password` is required unless authProvider is 'google' (src/models/user.js:17-22).
  await User.create([
    {
      _id: USER_ID,
      name: 'Asha',
      email: 'asha@example.com',
      role: 'professional',
      password: 'test-password',
    },
    {
      _id: OWNER_ID,
      name: 'Owner',
      email: 'owner@example.com',
      role: 'entity_manager',
      password: 'test-password',
    },
  ]);

  const entityBase = {
    name: 'Biz Center',
    business_name: 'Biz Center',
    address: new mongoose.Types.ObjectId(),
    city: 'Metro',
    state: 'State',
    type: 'Cafe',
    walletBalance: 0,
    location: { type: 'Point', coordinates: [77.123, 28.456] },
  };

  await Entity.create([
    { _id: ENTITY_ID, ...entityBase, owner: OWNER_ID },
    // Referral-partner-onboarded venue: Entity.owner is optional and never set for these.
    { _id: ORPHAN_ENTITY_ID, ...entityBase, name: 'Orphan Cafe' },
  ]);

  await Table.create({
    _id: TABLE_ID,
    entity: ENTITY_ID,
    occupancy: 4,
    isAvailable: true,
    table_no: 'T1',
  });
};

/** A booking that is live right now unless overridden. */
const makeBooking = async (overrides = {}) => {
  const now = Date.now();
  return Booking.create({
    user_id: USER_ID,
    entity_id: ENTITY_ID,
    booking_type: 'Day',
    booking_name: 'Individual',
    durationType: 'hourly',
    starts_at: new Date(now - 30 * 60 * 1000),
    ends_at: new Date(now + 30 * 60 * 1000),
    table_no: [TABLE_ID],
    no_of_guests: 1,
    booking_status: 'CONFIRMED',
    ...overrides,
  });
};

test('callWaiter', async (t) => {
  t.before(async () => {
    await dbSetup.connect();
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  // ── Regression: both original blockers ───────────────────────────────────
  // 1. NOTIFICATION_TITLES was never imported → ReferenceError → 500.
  // 2. createAndQueueNotification was called with 3 args against a 16-positional
  //    signature → Notification.create ValidationError → 500.
  // Either regression turns this into a 500 with no Notification document.
  await t.test('creates a notification addressed to the entity owner', async () => {
    await seed();
    const booking = await makeBooking();

    const res = await call(booking._id, USER_ID);

    assert.strictEqual(res.statusCode, 200, `expected 200, got ${res.statusCode}: ${res.message}`);
    assert.strictEqual(res.success, true);

    const notifications = await Notification.find({ userId: OWNER_ID });
    assert.strictEqual(notifications.length, 1, 'entity owner should have exactly one notification');

    const notification = notifications[0];
    assert.strictEqual(notification.type, 'CALL_WAITER', 'type must be the string, not an object');
    assert.ok(notification.message, 'message is required and must be populated from fcmBody');
    assert.match(notification.message, /Asha/, 'message should name the customer');
    assert.match(notification.message, /Table T1/, 'message should name the table');
    assert.strictEqual(notification.data.tableNo, 'T1');
    assert.strictEqual(
      notification.data.url,
      '/entity-manager/all-bookings',
      'fcmData.url is required for the mobile wrapper to deep-link the push',
    );
  });

  await t.test('stamps the cooldown so the 429 branch is reachable', async () => {
    await seed();
    const booking = await makeBooking();

    const first = await call(booking._id, USER_ID);
    assert.strictEqual(first.statusCode, 200);

    // The original code never reached the save, leaving lastWaiterCalledAt permanently null.
    const saved = await Booking.findById(booking._id).lean();
    assert.ok(saved.lastWaiterCalledAt, 'lastWaiterCalledAt must persist after a successful call');

    const second = await call(booking._id, USER_ID);
    assert.strictEqual(second.statusCode, 429, 'second call within the cooldown must be rejected');
    assert.ok(second.error.retryAfterSeconds > 0, 'remaining cooldown must be machine-readable');
    assert.ok(second.error.retryAfterSeconds <= 120);
  });

  await t.test('allows a new call once the cooldown has elapsed', async () => {
    await seed();
    const booking = await makeBooking({
      lastWaiterCalledAt: new Date(Date.now() - 3 * 60 * 1000),
    });

    const res = await call(booking._id, USER_ID);
    assert.strictEqual(res.statusCode, 200);
  });

  await t.test('rejects a booking that is not currently running', async () => {
    await seed();
    const now = Date.now();
    const upcoming = await makeBooking({
      starts_at: new Date(now + 60 * 60 * 1000),
      ends_at: new Date(now + 2 * 60 * 60 * 1000),
    });

    const res = await call(upcoming._id, USER_ID);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(await Notification.countDocuments({ userId: OWNER_ID }), 0);
  });

  await t.test('rejects a booking that belongs to someone else', async () => {
    await seed();
    const booking = await makeBooking();

    const res = await call(booking._id, new mongoose.Types.ObjectId());
    assert.strictEqual(res.statusCode, 404);
  });

  await t.test('returns a clear 409 for a venue with no owner, not a confusing 404', async () => {
    await seed();
    const booking = await makeBooking({ entity_id: ORPHAN_ENTITY_ID });

    const res = await call(booking._id, USER_ID);
    assert.strictEqual(res.statusCode, 409, 'owner-less venues must not report "not found"');
    assert.match(res.message, /staff member/i, 'message should tell the customer what to do next');
  });

  await t.test('does not burn the cooldown when delivery fails', async (t) => {
    await seed();
    const booking = await makeBooking();

    // Mocked at Notification.create rather than at createAndQueueNotification: the helper
    // destructures that function at module load, so replacing the module property after the
    // fact would not intercept the call. Notification.create is a call-time property access.
    t.mock.method(Notification, 'create', async () => {
      throw new Error('Mongo unavailable');
    });

    const res = await call(booking._id, USER_ID);

    assert.strictEqual(res.statusCode, 502, 'a delivery failure must not masquerade as success');
    const saved = await Booking.findById(booking._id).lean();
    assert.strictEqual(
      saved.lastWaiterCalledAt,
      undefined,
      'a failed call must leave the customer free to retry immediately',
    );
  });
});
