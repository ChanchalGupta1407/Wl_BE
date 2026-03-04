const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Plan = require('../../src/models/plan');
const ActiveSubscription = require('../../src/models/activeSubscription');
const User = require('../../src/models/user');
const subscriptionService = require('../../src/services/subscriptionService');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Subscription API Integration Tests (In-Memory DB)', async (t) => {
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
    const PLAN_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Test Prof',
            email: 'prof@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1111111111'
        });

        await Plan.create({
            _id: PLAN_ID,
            planId: 'pro_individual_monthly',
            name: 'Pro Plan Monthly',
            userType: 'individual',
            period: 'month',
            planPrice: 1500,
            features: ['Free WiFI', 'Meeting Rooms'],
            isActive: true
        });
    }

    await t.test('POST /api/subscriptions/subscribe - successful init', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        // Mock Razorpay creation within service, since we don't want to hit real Razorpay APIs
        t.mock.method(subscriptionService, 'createSubscription', async () => ({
            subscriptionId: 'sub_rzp_mock123',
            amount: 1500
        }));

        const response = await request(app)
            .post('/api/subscriptions/subscribe')
            .set('Authorization', 'Bearer fake_token')
            .send({
                planId: PLAN_ID.toString(),
                subscriberId: USER_ID.toString(),
                subscriberType: 'User'
            })
            .expect(201);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.subscriptionId, 'sub_rzp_mock123');

        // Service generally handles creating ActiveSubscription if mocked fully,
        // but since we override `createSubscription` entirely we just check HTTP response.
    });

    await t.test('POST /api/subscriptions/verify-payment - completes subscription', async (t) => {
        await seedDatabase();

        const SUB_ID = new mongoose.Types.ObjectId();
        await ActiveSubscription.create({
            _id: SUB_ID,
            plan: PLAN_ID,
            subscriber: USER_ID,
            subscriberType: 'User',
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_mock123'
        });

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        // In a real environment, razorpay sends webhooks or you verify signature. We mock verify.
        const razorpayService = require('../../src/services/razorpayService');
        t.mock.method(razorpayService, 'verifyPaymentSignature', () => true);
        t.mock.method(razorpayService, 'fetchPayment', async () => ({
            status: 'captured',
            amount: 150000,
            currency: 'INR',
            method: 'upi',
            created_at: Math.floor(Date.now() / 1000)
        }));

        const response = await request(app)
            .post('/api/subscriptions/verify-payment')
            .set('Authorization', 'Bearer fake_token')
            .send({
                subscriptionId: SUB_ID.toString(),
                razorpay_order_id: 'sub_rzp_mock123', // Some integrations pass sub id here
                razorpay_payment_id: 'pay_test123',
                razorpay_signature: 'valid_sig',
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);

        const activatedSub = await ActiveSubscription.findById(SUB_ID);
        assert.ok(activatedSub);
        assert.strictEqual(activatedSub.status, 'active');
    });

    await t.test('GET /api/subscriptions/status - returns active subscription', async (t) => {
        await seedDatabase();

        const SUB_ID = new mongoose.Types.ObjectId();
        await ActiveSubscription.create({
            _id: SUB_ID,
            plan: PLAN_ID,
            subscriber: USER_ID,
            subscriberType: 'User',
            status: 'active',
            startDate: new Date(),
            endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        });

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        const response = await request(app)
            .get('/api/subscriptions/status')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.status, 'active');
        assert.ok(response.body.data.plan);
    });
});
