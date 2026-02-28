const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const Plan = require('../../src/models/plans');
const ActiveSubscription = require('../../src/models/activeSubscription');
const User = require('../../src/models/user');
const subscriptionService = require('../../src/services/subscriptionService');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('Subscription API Integration Tests', async (t) => {
    logger.level = 'error';

    const USER_ID = '111111111111111111111111';
    const SUB_ID = '666666666666666666666666';
    const PLAN_ID = '777777777777777777777777';

    const mockUser = {
        _id: USER_ID,
        name: 'Test Prof',
        email: 'prof@example.com',
        role: 'professional',
        save: async function () { return this; }
    };

    const mockQuery = (data) => ({
        select: function () { return this; },
        populate: function () { return this; },
        lean: function () { return this; },
        session: function () { return this; },
        exec: async function () { return data; },
        then: function (resolve) { return resolve(data); }
    });

    t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID,
        role: 'professional',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => mockQuery(mockUser));
    t.mock.method(User, 'findOne', () => mockQuery(mockUser));
    t.mock.method(Plan, 'findById', () => mockQuery({ _id: PLAN_ID, period: 'month', name: 'Pro Plan' }));
    t.mock.method(ActiveSubscription, 'findById', () => mockQuery({
        _id: SUB_ID,
        status: 'pending_payment',
        subscriber: USER_ID,
        subscriberType: 'User',
        save: async function () { return this; }
    }));
    t.mock.method(ActiveSubscription, 'find', () => mockQuery([{ _id: SUB_ID, status: 'active', endDate: new Date(Date.now() + 86400000) }]));
    t.mock.method(ActiveSubscription, 'findOne', () => mockQuery({ _id: SUB_ID, status: 'active' }));

    await t.test('POST /api/subscriptions/subscribe - successful init', async (t) => {
        t.mock.method(subscriptionService, 'createSubscription', async () => ({
            subscriptionId: 'sub_test123',
            amount: 1000
        }));

        const response = await request(app)
            .post('/api/subscriptions/subscribe')
            .set('Authorization', 'Bearer fake_token')
            .send({
                planId: PLAN_ID,
                subscriberId: USER_ID,
                subscriberType: 'User'
            })
            .expect(201);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.data.subscriptionId);
    });

    await t.test('POST /api/subscriptions/verify-payment - completes subscription', async (t) => {
        const response = await request(app)
            .post('/api/subscriptions/verify-payment')
            .set('Authorization', 'Bearer fake_token')
            .send({
                subscriptionId: SUB_ID,
                razorpay_order_id: 'order_test123',
                razorpay_payment_id: 'pay_test123',
                razorpay_signature: 'valid_sig',
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);
    });

    await t.test('GET /api/subscriptions/status - returns active subscription', async (t) => {
        const response = await request(app)
            .get('/api/subscriptions/status')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.status, 'active');
    });
});
