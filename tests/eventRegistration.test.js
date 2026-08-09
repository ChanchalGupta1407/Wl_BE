const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const adminEventController = require('../src/controllers/adminEventController');
const eventController = require('../src/controllers/eventController');
require('../src/models/address');
const Event = require('../src/models/event');
const EventRegistration = require('../src/models/eventRegistration');
const Entity = require('../src/models/entity');
const PaymentTransaction = require('../src/models/paymentTransaction');
const User = require('../src/models/user');
const razorpayService = require('../src/services/razorpayService');
const logger = require('../src/utils/logger');
const dbSetup = require('./setup');

const createMockRes = (resolve) => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    if (resolve) {
      resolve({ statusCode: res.statusCode, body: data });
    }
    return res;
  };
  return res;
};

test('Event registration controller tests', async (t) => {
  logger.level = 'error';

  t.before(async () => {
    await dbSetup.connect();
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  const HOST_ID = new mongoose.Types.ObjectId();
  const USER_ID = new mongoose.Types.ObjectId();
  const USER_TWO_ID = new mongoose.Types.ObjectId();
  const VENUE_ID = new mongoose.Types.ObjectId();

  async function seedBaseEvent({ remainingSeats = 10 } = {}) {
    await User.create([
      {
        _id: HOST_ID,
        name: 'Event Host',
        email: 'host@example.com',
        password: 'hashed-password',
        role: 'professional',
      },
      {
        _id: USER_ID,
        name: 'Paid User',
        email: 'paid@example.com',
        password: 'hashed-password',
        role: 'professional',
      },
      {
        _id: USER_TWO_ID,
        name: 'Second User',
        email: 'second@example.com',
        password: 'hashed-password',
        role: 'professional',
      },
    ]);

    await Entity.create({
      _id: VENUE_ID,
      owner: HOST_ID,
      name: 'Entity Venue',
      walletBalance: 0,
      address: new mongoose.Types.ObjectId(),
      city: 'Jaipur',
      state: 'Rajasthan',
      type: 'Cafe',
      location: { type: 'Point', coordinates: [75.8, 26.9] },
    });

    return Event.create({
      title: 'Test Event',
      tagline: 'Tagline',
      description: 'Deep debug event',
      category: ['Board Games'],
      startDateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
      endDateTime: new Date(Date.now() + 27 * 60 * 60 * 1000),
      capacity: 10,
      remainingSeats,
      pricingType: 'Paid',
      price: 200,
      status: 'Approved',
      venueApprovalStatus: 'Approved',
      venueId: VENUE_ID,
      hostId: HOST_ID,
      createdBy: HOST_ID,
      visibility: 'public',
      image: 'https://example.com/event.jpg',
      images: ['https://example.com/event.jpg'],
      location: {
        search: 'Jaipur',
        fullAddress: 'Jaipur, Rajasthan',
        city: 'Jaipur',
        state: 'Rajasthan',
        postalCode: '302015',
      },
      groupingOffers: [{ people: 2, price: 180 }],
    });
  }

  await t.test(
    'verifyEventPaymentAndRegister stores paidAmount and decrements remaining seats',
    async (t) => {
      const event = await seedBaseEvent({ remainingSeats: 10 });

      await EventRegistration.create({
        eventId: event._id,
        userId: HOST_ID,
        bookedSeats: 4,
        totalAmount: 800,
        paymentStatus: 'Pending',
        paymentMethod: 'online',
        joinedStatus: 'Confirmed',
        paidAmount: 0,
      });

      const transaction = await PaymentTransaction.create({
        user: USER_ID,
        orderId: 'order_test_paid',
        amount: 360,
        currency: 'INR',
        status: 'pending',
        type: 'event_registration',
        metadata: {
          eventId: event._id,
          bookedSeats: 2,
          seatPrice: 180,
          subtotal: 360,
          couponCode: '',
          couponDiscount: 0,
          groupOfferPeople: 2,
        },
      });

      t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
      // order_id and currency are part of a real Razorpay payment entity; finalization now binds
      // the payment to this order and currency, not just the amount.
      t.mock.method(razorpayService, 'fetchPayment', async () => ({
        status: 'captured',
        amount: 36000,
        order_id: 'order_test_paid',
        currency: 'INR',
      }));

      const result = await new Promise((resolve, reject) => {
        const req = {
          body: {
            orderId: 'order_test_paid',
            paymentId: 'pay_test_paid',
            signature: 'sig_test_paid',
            transactionId: transaction._id.toString(),
          },
          user: { user_id: USER_ID },
        };

        eventController.verifyEventPaymentAndRegister(req, createMockRes(resolve), (error) =>
          reject(error),
        );
      });

      if (result.statusCode !== 200) {
        console.log('DEBUG: verifyEventPaymentAndRegister failed:', JSON.stringify(result.body, null, 2));
      }

      assert.strictEqual(result.statusCode, 200);
      assert.strictEqual(result.body.success, true);
      assert.strictEqual(result.body.data.registration.paidAmount, 360);

      const savedRegistration = await EventRegistration.findOne({
        eventId: event._id,
        userId: USER_ID,
      }).lean();
      const updatedEvent = await Event.findById(event._id).lean();

      assert.ok(savedRegistration);
      assert.strictEqual(savedRegistration.paymentStatus, 'Paid');
      assert.strictEqual(savedRegistration.paidAmount, 360);
      assert.strictEqual(updatedEvent.remainingSeats, 4);
    },
  );

  await t.test('getEventById recalculates stale remaining seats from registrations', async () => {
    const event = await seedBaseEvent({ remainingSeats: 6 });

    await EventRegistration.create([
      {
        eventId: event._id,
        userId: HOST_ID,
        bookedSeats: 4,
        totalAmount: 800,
        paymentStatus: 'Pending',
        paymentMethod: 'online',
        joinedStatus: 'Confirmed',
      },
      {
        eventId: event._id,
        userId: USER_ID,
        bookedSeats: 2,
        totalAmount: 360,
        paymentStatus: 'Paid',
        paymentMethod: 'online',
        joinedStatus: 'Confirmed',
        paidAmount: 360,
      },
      {
        eventId: event._id,
        userId: USER_TWO_ID,
        bookedSeats: 2,
        totalAmount: 360,
        paymentStatus: 'Paid',
        paymentMethod: 'online',
        joinedStatus: 'Confirmed',
        paidAmount: 360,
      },
    ]);

    const result = await new Promise((resolve, reject) => {
      const req = {
        params: { id: event._id.toString() },
      };

      eventController.getEventById(req, createMockRes(resolve), (error) => reject(error));
    });

    if (result.statusCode !== 200 || !result.body.data) {
      console.log('DEBUG: getEventById failed:', JSON.stringify(result.body, null, 2));
    }

    assert.strictEqual(result.statusCode, 200);
    assert.strictEqual(result.body.success, true);
    assert.strictEqual(result.body.remainingSeats, 2);

    const updatedEvent = await Event.findById(event._id).lean();
    assert.strictEqual(updatedEvent.remainingSeats, 2);
  });

  await t.test('public event detail does not expose attendee emails', async () => {
    const event = await seedBaseEvent({ remainingSeats: 8 });

    await EventRegistration.create({
      eventId: event._id,
      userId: USER_ID,
      bookedSeats: 2,
      totalAmount: 360,
      paymentStatus: 'Paid',
      paymentMethod: 'online',
      joinedStatus: 'Confirmed',
      paidAmount: 360,
    });

    const result = await new Promise((resolve, reject) => {
      const req = { params: { id: event._id.toString() } };
      eventController.getEventById(req, createMockRes(resolve), (error) => reject(error));
    });

    assert.strictEqual(result.statusCode, 200);
    assert.strictEqual(result.body.success, true);
    assert.ok(Array.isArray(result.body.attendees));
    assert.ok(result.body.attendees.length > 0);
    assert.strictEqual(result.body.attendees[0].user.email, undefined);
  });

  await t.test('adminUpdateEvent ignores client supplied remainingSeats', async () => {
    const event = await seedBaseEvent({ remainingSeats: 8 });
    await Event.updateOne(
      { _id: event._id },
      { $set: { status: 'Pending Approval', venueApprovalStatus: 'Pending' } },
    );

    const result = await new Promise((resolve, reject) => {
      const req = {
        params: { id: event._id.toString() },
        body: {
          title: 'Updated Event Title',
          remainingSeats: 99,
        },
      };

      adminEventController.adminUpdateEvent(req, createMockRes(resolve), (error) => reject(error));
    });

    if (result.statusCode !== 200) {
      console.log('DEBUG: adminUpdateEvent failed:', JSON.stringify(result.body, null, 2));
    }

    assert.strictEqual(result.statusCode, 200);
    assert.strictEqual(result.body.success, true);
    assert.strictEqual(result.body.data.title, 'Updated Event Title');
    assert.strictEqual(result.body.data.remainingSeats, 8);

    const updatedEvent = await Event.findById(event._id).lean();
    assert.strictEqual(updatedEvent.remainingSeats, 8);
  });

  // ─── Ticket tier pricing ───

  async function seedTieredEvent() {
    const event = await seedBaseEvent({ remainingSeats: 10 });
    await Event.updateOne(
      { _id: event._id },
      {
        $set: {
          // Mirrors the reported bug: a dearer VIP tier listed first, whose 2+ group price
          // (888) is still higher than the cheaper General tier's base price (676).
          ticketTiers: [
            { categoryName: 'vip', price: 999, groupingOffers: [{ people: 2, price: 888 }] },
            { categoryName: 'general', price: 676, groupingOffers: [] },
          ],
        },
      },
    );
    return Event.findById(event._id);
  }

  await t.test('prices the selected ticket tier, not the first one', async () => {
    const event = await seedTieredEvent();
    const generalTier = event.ticketTiers.find((tier) => tier.categoryName === 'general');

    const result = await new Promise((resolve, reject) => {
      const req = {
        body: {
          eventId: event._id.toString(),
          bookedSeats: 2,
          ticketCategory: 'general',
          ticketTierId: generalTier._id.toString(),
        },
        user: { user_id: USER_ID },
      };
      eventController.calculateEventPrice(req, createMockRes(resolve), (error) => reject(error));
    });

    assert.strictEqual(result.statusCode, 200);
    // Was 888/seat and 1776 total: VIP's group offer applied to a General selection.
    assert.strictEqual(result.body.seatPrice, 676);
    assert.strictEqual(result.body.subtotal, 1352);
    assert.strictEqual(result.body.amount, 1352);
    assert.strictEqual(result.body.groupOfferPeople, null);
    assert.strictEqual(result.body.ticketCategory, 'general');
  });

  await t.test('resolves the tier by name regardless of case and padding', async () => {
    const event = await seedTieredEvent();

    const result = await new Promise((resolve, reject) => {
      const req = {
        body: { eventId: event._id.toString(), bookedSeats: 1, ticketCategory: '  GENERAL ' },
        user: { user_id: USER_ID },
      };
      eventController.calculateEventPrice(req, createMockRes(resolve), (error) => reject(error));
    });

    assert.strictEqual(result.statusCode, 200);
    // A miss used to silently fall back to the legacy event.price of 200.
    assert.strictEqual(result.body.seatPrice, 676);
    assert.strictEqual(result.body.ticketCategory, 'general');
  });

  await t.test('persists the purchased tier on a paid registration', async () => {
    const event = await seedTieredEvent();
    const generalTier = event.ticketTiers.find((tier) => tier.categoryName === 'general');

    const transaction = await PaymentTransaction.create({
      user: USER_ID,
      orderId: 'order_tier_general',
      amount: 1352,
      currency: 'INR',
      status: 'pending',
      type: 'event_registration',
      metadata: {
        eventId: event._id,
        bookedSeats: 2,
        seatPrice: 676,
        subtotal: 1352,
        couponCode: '',
        couponDiscount: 0,
        groupOfferPeople: null,
        ticketTierId: generalTier._id,
        ticketCategory: 'general',
      },
    });

    t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
    t.mock.method(razorpayService, 'fetchPayment', async () => ({
      status: 'captured',
      amount: 135200,
      order_id: 'order_tier_general',
      currency: 'INR',
    }));

    const result = await new Promise((resolve, reject) => {
      const req = {
        body: {
          orderId: 'order_tier_general',
          paymentId: 'pay_tier_general',
          signature: 'sig_tier_general',
          transactionId: transaction._id.toString(),
        },
        user: { user_id: USER_ID },
      };
      eventController.verifyEventPaymentAndRegister(req, createMockRes(resolve), (error) =>
        reject(error),
      );
    });

    assert.strictEqual(result.statusCode, 200);

    const saved = await EventRegistration.findOne({ eventId: event._id, userId: USER_ID }).lean();
    assert.ok(saved);
    // Previously every paid registration fell back to the schema default of 'General'.
    assert.strictEqual(saved.ticketCategory, 'general');
    assert.strictEqual(String(saved.ticketTierId), String(generalTier._id));
    assert.strictEqual(saved.seatPrice, 676);
  });

  // ─── Payment verification ───

  await t.test('rejects finalization when payment proof is omitted', async () => {
    const event = await seedBaseEvent({ remainingSeats: 10 });

    const transaction = await PaymentTransaction.create({
      user: USER_ID,
      orderId: 'order_bypass',
      amount: 360,
      currency: 'INR',
      status: 'pending',
      type: 'event_registration',
      metadata: { eventId: event._id, bookedSeats: 2, seatPrice: 180, subtotal: 360 },
    });

    const signatureCheck = t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
    const paymentFetch = t.mock.method(razorpayService, 'fetchPayment', async () => ({
      status: 'captured',
      amount: 36000,
      order_id: 'order_bypass',
      currency: 'INR',
    }));

    const result = await new Promise((resolve, reject) => {
      // The exploit: everything but transactionId omitted. Both payment gates used to be
      // conditional on these very fields, so leaving them out skipped verification entirely.
      const req = {
        body: { transactionId: transaction._id.toString() },
        user: { user_id: USER_ID },
      };
      eventController.verifyEventPaymentAndRegister(req, createMockRes(resolve), (error) =>
        reject(error),
      );
    });

    assert.strictEqual(result.statusCode, 400);
    assert.strictEqual(result.body.success, false);
    assert.strictEqual(signatureCheck.mock.callCount(), 0);
    assert.strictEqual(paymentFetch.mock.callCount(), 0);

    const registration = await EventRegistration.findOne({ eventId: event._id, userId: USER_ID });
    assert.strictEqual(registration, null);

    const reloaded = await PaymentTransaction.findById(transaction._id).lean();
    assert.strictEqual(reloaded.status, 'pending');
  });

  await t.test('rejects a captured payment that belongs to a different order', async () => {
    const event = await seedBaseEvent({ remainingSeats: 10 });

    const transaction = await PaymentTransaction.create({
      user: USER_ID,
      orderId: 'order_expected',
      amount: 360,
      currency: 'INR',
      status: 'pending',
      type: 'event_registration',
      metadata: { eventId: event._id, bookedSeats: 2, seatPrice: 180, subtotal: 360 },
    });

    t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
    t.mock.method(razorpayService, 'fetchPayment', async () => ({
      status: 'captured',
      amount: 36000,
      order_id: 'order_someone_else',
      currency: 'INR',
    }));

    const result = await new Promise((resolve, reject) => {
      const req = {
        body: {
          orderId: 'order_expected',
          paymentId: 'pay_unrelated',
          signature: 'sig',
          transactionId: transaction._id.toString(),
        },
        user: { user_id: USER_ID },
      };
      eventController.verifyEventPaymentAndRegister(req, createMockRes(resolve), (error) =>
        reject(error),
      );
    });

    assert.strictEqual(result.statusCode, 400);
    const registration = await EventRegistration.findOne({ eventId: event._id, userId: USER_ID });
    assert.strictEqual(registration, null);
  });

  await t.test('rejects finalizing a transaction belonging to another user', async () => {
    const event = await seedBaseEvent({ remainingSeats: 10 });

    const transaction = await PaymentTransaction.create({
      user: USER_ID,
      orderId: 'order_owned',
      amount: 360,
      currency: 'INR',
      status: 'pending',
      type: 'event_registration',
      metadata: { eventId: event._id, bookedSeats: 2, seatPrice: 180, subtotal: 360 },
    });

    t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
    t.mock.method(razorpayService, 'fetchPayment', async () => ({
      status: 'captured',
      amount: 36000,
      order_id: 'order_owned',
      currency: 'INR',
    }));

    const result = await new Promise((resolve, reject) => {
      const req = {
        body: {
          orderId: 'order_owned',
          paymentId: 'pay_owned',
          signature: 'sig',
          transactionId: transaction._id.toString(),
        },
        user: { user_id: USER_TWO_ID },
      };
      eventController.verifyEventPaymentAndRegister(req, createMockRes(resolve), (error) =>
        reject(error),
      );
    });

    assert.strictEqual(result.statusCode, 400);
    const registration = await EventRegistration.findOne({
      eventId: event._id,
      userId: USER_TWO_ID,
    });
    assert.strictEqual(registration, null);
  });
});
