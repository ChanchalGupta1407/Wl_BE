const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Booking = require('../../src/models/booking');
const Entity = require('../../src/models/entity');
const User = require('../../src/models/user');
const PaymentTransaction = require('../../src/models/paymentTransaction');
const Table = require('../../src/models/tables');
const razorpayService = require('../../src/services/razorpayService');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Payment API Integration Tests (In-Memory DB)', async (t) => {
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

  async function seedDatabase() {
    await User.create({
      _id: USER_ID,
      name: 'Test Payment User',
      email: 'pay_user@example.com',
      password: 'hashedTestPswd123',
      role: 'professional',
      mobileNo: '1111111111',
    });

    await Entity.create({
      _id: ENTITY_ID,
      owner: USER_ID,
      name: 'Payment Entity',
      allowIndividualBooking: true,
      address: new mongoose.Types.ObjectId(),
      city: 'Metro',
      state: 'State',
      type: 'Cafe',
      walletBalance: 0,
      location: { type: 'Point', coordinates: [77.123, 28.456] },
    });

    await Table.create({
      _id: TABLE_ID,
      entity: ENTITY_ID,
      occupancy: 4,
      isAvailable: true,
      table_no: 'T1',
    });
  }

  await t.test('POST /api/payment/create-payment-order - successful', async (t) => {
    await seedDatabase();

    t.mock.method(jwt, 'verify', () => ({
      user_id: USER_ID.toString(),
      role: 'professional',
      isOtpAuth: false,
    }));

    // Keep Razorpay mocked; we don't want to actually ping Razorpay in unit tests
    t.mock.method(razorpayService, 'createRazorpayOrder', async () => ({ id: 'order_test123' }));

    const response = await request(app)
      .post('/api/payment/create-payment-order')
      .set('Authorization', 'Bearer fake_token')
      .send({
        amount: 500,
        originalAmount: 500,
        currency: 'INR',
        receipt: 'receipt_123',
        bookingData: {
          table_no: [TABLE_ID.toString()],
        },
      });

    assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
    assert.strictEqual(response.body.success, true);
    assert.strictEqual(response.body.order.id, 'order_test123');

    // Check if the transaction was created in the DB as pending
    const tx = await PaymentTransaction.findOne({ orderId: 'order_test123' });
    assert.ok(tx);
    assert.strictEqual(tx.status, 'pending');
    assert.strictEqual(tx.amount, 500);
  });

  await t.test(
    'POST /api/payment/verify-and-create-booking - successful verification',
    async (t) => {
      await seedDatabase();

      // Create the pending transaction that would result from create-payment-order
      const tx = await PaymentTransaction.create({
        user: USER_ID,
        paymentId: null,
        orderId: 'order_test123',
        amount: 500,
        finalAmount: 500,
        status: 'pending',
        bookingData: {
          entity_id: ENTITY_ID.toString(),
          booking_type: 'Day',
          booking_name: 'Individual',
          durationType: 'hourly',
          starts_at: new Date(Date.now() + 86400000).toISOString(),
          ends_at: new Date(Date.now() + 90000000).toISOString(),
          table_no: [TABLE_ID.toString()],
          no_of_guests: 2,
        },
      });

      t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID.toString(),
        role: 'professional',
        isOtpAuth: false,
      }));

      t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
      t.mock.method(razorpayService, 'fetchPayment', async () => ({
        status: 'captured',
        method: 'upi',
        bank: 'SBI',
      }));

      const response = await request(app)
        .post('/api/payment/verify-and-create-booking')
        .set('Authorization', 'Bearer fake_token')
        .send({
          orderId: 'order_test123',
          paymentId: 'pay_test123',
          signature: 'valid_sig',
          transactionId: tx._id.toString(),
          bookingData: {
            entity_id: ENTITY_ID.toString(),
            booking_type: 'Day',
            booking_name: 'Individual',
            durationType: 'hourly',
            starts_at: new Date(Date.now() + 86400000).toISOString(),
            ends_at: new Date(Date.now() + 90000000).toISOString(),
            table_no: [TABLE_ID.toString()],
            no_of_guests: 2,
          },
        });

      assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
      assert.strictEqual(response.body.success, true);

      // Verify DB updates
      const updatedTx = await PaymentTransaction.findById(tx._id);
      assert.strictEqual(updatedTx.status, 'completed');
      assert.strictEqual(updatedTx.paymentId, 'pay_test123');
      assert.ok(updatedTx.bookingId); // The endpoint should have linked the newly created booking

      const newBooking = await Booking.findById(updatedTx.bookingId);
      assert.ok(newBooking);
      assert.strictEqual(newBooking.booking_status, 'CONFIRMED');
      assert.strictEqual(newBooking.payment_id, tx._id.toString()); // Controller sets payment_id to transaction._id
    },
  );

  await t.test(
    'POST /api/payment/verify-and-create-booking - successful verification with CREDIT_ONLY (free booking)',
    async (t) => {
      await seedDatabase();

      const tx = await PaymentTransaction.create({
        user: USER_ID,
        paymentId: null,
        orderId: 'order_free_123',
        amount: 500,
        finalAmount: 0,
        status: 'pending',
        bookingData: {
          entity_id: ENTITY_ID.toString(),
          booking_type: 'Day',
          booking_name: 'Individual',
          durationType: 'hourly',
          starts_at: new Date(Date.now() + 86400000).toISOString(),
          ends_at: new Date(Date.now() + 90000000).toISOString(),
          table_no: [TABLE_ID.toString()],
          no_of_guests: 2,
        },
      });

      t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID.toString(),
        role: 'professional',
        isOtpAuth: false,
      }));

      const response = await request(app)
        .post('/api/payment/verify-and-create-booking')
        .set('Authorization', 'Bearer fake_token')
        .send({
          orderId: 'order_free_123',
          paymentId: 'CREDIT_ONLY',
          signature: 'N/A',
          transactionId: tx._id.toString(),
          bookingData: {
            entity_id: ENTITY_ID.toString(),
            booking_type: 'Day',
            booking_name: 'Individual',
            durationType: 'hourly',
            starts_at: new Date(Date.now() + 86400000).toISOString(),
            ends_at: new Date(Date.now() + 90000000).toISOString(),
            table_no: [TABLE_ID.toString()],
            no_of_guests: 2,
          },
        });

      assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
      assert.strictEqual(response.body.success, true);

      // Verify DB updates
      const updatedTx = await PaymentTransaction.findById(tx._id);
      assert.strictEqual(updatedTx.status, 'completed');
      assert.strictEqual(updatedTx.paymentId, 'CREDIT_ONLY');
      assert.ok(updatedTx.bookingId);

      const newBooking = await Booking.findById(updatedTx.bookingId);
      assert.ok(newBooking);
      assert.strictEqual(newBooking.booking_status, 'CONFIRMED');
      assert.strictEqual(newBooking.payment_id, tx._id.toString());
    },
  );
});
