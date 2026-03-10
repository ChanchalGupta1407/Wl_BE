const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const ActiveSubscription = require('../src/models/activeSubscription');
const Plan = require('../src/models/plan'); 
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const CreditPoint = require('../src/models/creditpoint');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runSubscriptionRecovery } = require('../src/cron/subscriptionRecoveryCron');
const dbSetup = require('./setup');

test('Subscription Recovery Cron Job tests (In-Memory DB)', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'warn', () => { });
    t.mock.method(logger, 'error', () => { });
    t.mock.method(emailService, 'sendEmail', async () => { });
    process.env.ADMIN_ALERT_EMAIL = 'solutionsdeotech@gmail.com';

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
        await dbSetup.clearDatabase();
        await User.create({
            _id: USER_ID,
            name: 'Test User',
            email: 'solutionsdeotech@gmail.com',
            mobile: '9999999999',
            password: 'password123',
            role: 'professional',
            isVerified: true,
            isEmailVerified: true
        });
        await Plan.create({
            _id: PLAN_ID,
            planId: 'plan_123',
            name: 'Test Plan',
            userType: 'individual',
            period: 'month',
            planPrice: 500,
            isActive: true
        });
    }

    await t.test('runSubscriptionRecovery - activates subscription if payment is captured (recurring)', async (t) => {
        await seedDatabase();

        const thirtyOneMinAgo = new Date(Date.now() - 31 * 60 * 1000);
        const SUB_ID = new mongoose.Types.ObjectId();

        const dummySub = await ActiveSubscription.create({
            _id: SUB_ID,
            plan: PLAN_ID,
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_123',
            subscriberType: 'User',
            subscriber: USER_ID,
            recoveryAttempts: 0
        });
        await ActiveSubscription.collection.updateOne({ _id: SUB_ID }, { $set: { createdAt: thirtyOneMinAgo } });

        // Razorpay confirms payment is captured and subscription is alive
        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'active',
            payment_id: 'pay_rzp_123'
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.recovered, 1);

        const updatedSub = await ActiveSubscription.findById(SUB_ID);
        assert.strictEqual(updatedSub.status, 'active');
        assert.strictEqual(updatedSub.recoveryAttempts, 0);
        assert.ok(updatedSub.paymentDetails);
        assert.strictEqual(updatedSub.paymentDetails.paymentId, 'pay_rzp_123');

        // User should have their activeSubscription linked
        const user = await User.findById(USER_ID);
        assert.strictEqual(user.activeSubscription.toString(), SUB_ID.toString());

        // Monthly plans award credit points
        const generatedCredits = await CreditPoint.find({ userId: USER_ID, source: 'SUBSCRIPTION' });
        assert.ok(generatedCredits.length > 0, 'Should have awarded credits for monthly plan');
    });

    await t.test('runSubscriptionRecovery - halts subscription recovery if >24 hours stuck', async (t) => {
        await seedDatabase();

        const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);

        const sub = await ActiveSubscription.create({
            _id: new mongoose.Types.ObjectId(),
            plan: PLAN_ID,
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_123',
            subscriberType: 'User',
            subscriber: USER_ID
        });
        await ActiveSubscription.collection.updateOne({ _id: sub._id }, { $set: { createdAt: twentyFiveHoursAgo } });

        // Let's pretend Razorpay says it's halted or still pending
        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'halted'
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.failed, 1);

        const updatedSub = await ActiveSubscription.findById(sub._id);
        assert.strictEqual(updatedSub.status, 'failed_payment'); // Cron transitions state

        // Ensure User was NOT linked
        const user = await User.findById(USER_ID);
        assert.strictEqual(user.activeSubscription, undefined);
    });
    
    await t.test('runSubscriptionRecovery - recovers one-time subscription if order payment captured', async (t) => {
        await seedDatabase();
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
        const SUB_ID = new mongoose.Types.ObjectId();

        const dummySub = await ActiveSubscription.create({
            _id: SUB_ID,
            plan: PLAN_ID,
            status: 'pending_payment',
            billingType: 'one_time',
            paymentGatewayOrderId: 'order_one_time_123',
            subscriberType: 'User',
            subscriber: USER_ID,
            recoveryAttempts: 0
        });
        await ActiveSubscription.collection.updateOne({ _id: SUB_ID }, { $set: { createdAt: twoHoursAgo } });

        // Mock Razorpay orders.fetchPayments
        t.mock.method(razorpayService.razorpay.orders, 'fetchPayments', async () => ({
            items: [{ 
                status: 'captured', 
                id: 'pay_one_time_123', 
                amount: 150000,
                created_at: Math.floor(Date.now() / 1000)
            }]
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.recovered, 1);

        const updatedSub = await ActiveSubscription.findById(SUB_ID);
        assert.strictEqual(updatedSub.status, 'active');
        assert.strictEqual(updatedSub.paymentDetails.paymentId, 'pay_one_time_123');
    });

    await t.test('runSubscriptionRecovery - concurrency safety via processing_cron flag', async (t) => {
        await seedDatabase();

        const thirtyOneMinAgo = new Date(Date.now() - 31 * 60 * 1000);
        const sub = await ActiveSubscription.create({
            plan: PLAN_ID,
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_locked_123',
            subscriberType: 'User',
            subscriber: USER_ID,
            processing_cron: true, // Already locked
        });
        await ActiveSubscription.collection.updateOne({ _id: sub._id }, { $set: { createdAt: thirtyOneMinAgo } });

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.recovered, 0);
        assert.strictEqual(result.skipped, 1);
    });

    await t.test('runSubscriptionRecovery - awards different points for different plan periods', async (t) => {
        await seedDatabase();
        
        const periods = [
            { period: 'day', expectedPoints: 150 },
            { period: 'week', expectedPoints: 450 },
            { period: 'month', expectedPoints: 1250 }
        ];

        for (const { period, expectedPoints } of periods) {
            const plan = await Plan.create({
                planId: `${period}_plan_test`,
                name: `${period} Plan`,
                userType: 'individual',
                period: period,
                planPrice: 500,
                isActive: true
            });

            const sub = await ActiveSubscription.create({
                plan: plan._id,
                status: 'pending_payment',
                paymentGatewaySubscriptionId: `sub_${period}_123`,
                subscriberType: 'User',
                subscriber: USER_ID
            });
            await ActiveSubscription.collection.updateOne({ _id: sub._id }, { $set: { createdAt: new Date(Date.now() - 35 * 60 * 1000) } });

            t.mock.method(razorpayService, 'fetchSubscription', async () => ({
                status: 'active',
                payment_id: `pay_${period}_123`
            }));

            await runSubscriptionRecovery();

            const credits = await CreditPoint.findOne({ 
                userId: USER_ID, 
                sourceId: sub._id,
                points: expectedPoints 
            });
            assert.ok(credits, `Should have awarded ${expectedPoints} points for ${period} plan`);
        }
    });
});