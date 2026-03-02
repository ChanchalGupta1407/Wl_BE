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
            name: 'Recovery Sub User',
            email: 'recsub@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1111111111'
        });

        await Plan.create({
            _id: PLAN_ID,
            planId: 'monthly_plan',
            name: 'Monthly Plan',
            userType: 'individual',
            period: 'month',
            planPrice: 1500,
            features: [],
            isActive: true
        });

        // Ensure creditpoints collection exists to avoid CatalogChange error in transactions
        await CreditPoint.create({
            userId: USER_ID,
            points: 0,
            amount: 0,
            source: 'SYSTEM',
            status: 'INACTIVE'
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

        const dummySub = await ActiveSubscription.create({
            plan: PLAN_ID,
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_789',
            subscriberType: 'User',
            subscriber: USER_ID,
            recoveryAttempts: 0
        });
        await ActiveSubscription.collection.updateOne({ _id: dummySub._id }, { $set: { createdAt: twentyFiveHoursAgo } });

        // Let's pretend Razorpay says it's halted or still pending
        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'halted'
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.failed, 1);

        const failedSub = await ActiveSubscription.findById(dummySub._id);
        assert.strictEqual(failedSub.status, 'failed_payment'); // Cron transitions state

        // Ensure User was NOT linked
        const user = await User.findById(USER_ID);
        assert.strictEqual(user.activeSubscription, undefined);
    });
});