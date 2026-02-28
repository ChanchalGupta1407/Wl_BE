const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Booking = require('../../src/models/booking');
const Entity = require('../../src/models/entity');
const User = require('../../src/models/user');
const PaymentTransaction = require('../../src/models/paymentTransaction');
const CreditPoint = require('../../src/models/creditpoint');
const Table = require('../../src/models/tables');
const razorpayService = require('../../src/services/razorpayService');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('Payment API Integration Tests', async (t) => {
    logger.level = 'error';

    const USER_ID = '111111111111111111111111';
    const ENTITY_ID = '222222222222222222222222';
    const TX_ID = '555555555555555555555555';
    const BOOKING_ID = '444444444444444444444444';

    const mockUser = {
        _id: USER_ID,
        name: 'Test User',
        email: 'user@example.com',
        role: 'user',
        save: async function () { return this; }
    };

    const mockQuery = (data) => ({
        select: function () { return this; },
        populate: function () { return this; },
        lean: function () { return this; },
        session: function () { return this; },
        sort: function () { return this; },
        limit: function () { return this; },
        skip: function () { return this; },
        exec: async function () { return data; },
        then: function (resolve) { return resolve(data); }
    });

    t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID,
        role: 'user',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => mockQuery(mockUser));
    t.mock.method(User, 'findOne', () => mockQuery(mockUser));
    t.mock.method(Entity, 'findById', () => mockQuery({ _id: ENTITY_ID, owner: { _id: USER_ID, name: 'Owner' }, business_name: 'Biz' }));
    t.mock.method(PaymentTransaction, 'findById', () => mockQuery({
        _id: TX_ID,
        user: USER_ID,
        amount: 500,
        finalAmount: 500,
        status: 'pending',
        save: async function () { return this; }
    }));
    t.mock.method(PaymentTransaction, 'findOne', () => mockQuery({
        _id: TX_ID,
        status: 'pending',
        save: async function () { return this; }
    }));
    t.mock.method(PaymentTransaction, 'create', async () => ({ _id: TX_ID }));
    t.mock.method(PaymentTransaction, 'find', () => mockQuery([{ _id: TX_ID, amount: 500 }]));
    t.mock.method(PaymentTransaction, 'countDocuments', async () => 1);
    t.mock.method(Booking, 'findOne', () => mockQuery(null));
    t.mock.method(Booking, 'findById', () => mockQuery({ _id: BOOKING_ID }));
    t.mock.method(Booking.prototype, 'save', async function () { this._id = BOOKING_ID; return this; });
    t.mock.method(CreditPoint, 'aggregate', () => mockQuery([{ totalPoints: 100 }]));
    t.mock.method(Table, 'updateMany', async () => ({ modifiedCount: 1 }));

    // Mock mongoose transaction session
    t.mock.method(mongoose, 'startSession', async () => ({
        startTransaction: () => { },
        commitTransaction: async () => { },
        abortTransaction: async () => { },
        endSession: () => { },
        withTransaction: async (cb) => {
            const mockSession = { session: true };
            return await cb(mockSession);
        }
    }));

    // Mock razorpay service
    t.mock.method(razorpayService, 'createRazorpayOrder', async () => ({ id: 'order_test123' }));
    t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
    t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured', method: 'card', bank: 'HDFC' }));

    await t.test('POST /api/payment/create-payment-order - successful', async (t) => {
        const response = await request(app)
            .post('/api/payment/create-payment-order')
            .set('Authorization', 'Bearer fake_token')
            .send({
                amount: 500,
                originalAmount: 500,
                currency: 'INR',
                receipt: 'receipt_123',
                bookingData: {
                    table_no: ['111111111111111111111111']
                }
            });

        if (response.status !== 200) console.log('POST /api/payment/create-payment-order error:', response.body);

        assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.orderId);
    });

    await t.test('POST /api/payment/verify-and-create-booking - successful verification', async (t) => {
        const response = await request(app)
            .post('/api/payment/verify-and-create-booking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                orderId: 'order_test123',
                paymentId: 'pay_test123',
                signature: 'valid_sig',
                transactionId: TX_ID,
                bookingData: {
                    entity_id: ENTITY_ID,
                    starts_at: new Date(Date.now() + 86400000).toISOString(),
                    ends_at: new Date(Date.now() + 90000000).toISOString(),
                    table_no: ['111111111111111111111111'],
                    no_of_guests: 2
                }
            });

        if (response.status !== 200) console.log('POST /api/payment/verify-and-create-booking error:', response.body);

        assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
        assert.strictEqual(response.body.success, true);
    });

    await t.test('POST /api/payment/verify-and-create-booking - fails with missing signature', async (t) => {
        const response = await request(app)
            .post('/api/payment/verify-and-create-booking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                orderId: 'order_test123',
                paymentId: 'pay_test123',
                transactionId: TX_ID,
                bookingData: {
                    entity_id: ENTITY_ID,
                    starts_at: new Date(Date.now() + 86400000).toISOString(),
                    ends_at: new Date(Date.now() + 90000000).toISOString()
                }
            })
            .expect(400);

        assert.strictEqual(response.body.success, false);
    });

    await t.test('GET /api/payment/transactions - fetches transactions', async (t) => {
        const response = await request(app)
            .get('/api/payment/transactions')
            .set('Authorization', 'Bearer fake_token');

        if (response.status !== 200) console.log('GET /api/payment/transactions error:', response.body);

        assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
        assert.strictEqual(response.body.success, true);
        assert.ok(Array.isArray(response.body.data));
    });
});
