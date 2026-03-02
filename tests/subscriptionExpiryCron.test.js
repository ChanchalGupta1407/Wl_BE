const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const ActiveSubscription = require('../src/models/activeSubscription');
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const logger = require('../src/utils/logger');
const { runSubscriptionExpiryCheck } = require('../src/cron/subscriptionExpiryCron');
const dbSetup = require('./setup');

test('Subscription Expiry Cron Job tests (In-Memory DB)', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });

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
    const PLAN_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Sub Expiry User',
            email: 'subexpire@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1111111111'
        });

        await Entity.create({
            _id: ENTITY_ID,
            name: 'Sub Expiry Entity',
            business_name: 'Biz Center',
            type: 'Cafe',
            owner: new mongoose.Types.ObjectId(), // Some random owner
            address: new mongoose.Types.ObjectId(),
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });
    }

    await t.test('runSubscriptionExpiryCheck - expires subscriptions and clears user/entity refs', async (t) => {
        await seedDatabase();

        const SUB_ID_1 = new mongoose.Types.ObjectId();
        const SUB_ID_2 = new mongoose.Types.ObjectId();

        const now = new Date();
        const expiredDate = new Date(now.getTime() - 24 * 60 * 60 * 1000); // 1 day ago

        // 1. Expired subscription for a User
        await ActiveSubscription.create({
            _id: SUB_ID_1,
            plan: PLAN_ID,
            subscriberType: 'User',
            subscriber: USER_ID,
            status: 'active',
            startDate: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000), // 30 days ago
            endDate: expiredDate
        });

        // Ensure user is pointing to this subscription
        await User.findByIdAndUpdate(USER_ID, { activeSubscription: SUB_ID_1 });

        // 2. Expired subscription for an Entity
        await ActiveSubscription.create({
            _id: SUB_ID_2,
            plan: PLAN_ID,
            subscriberType: 'Entity',
            subscriber: ENTITY_ID,
            status: 'active',
            startDate: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
            endDate: expiredDate
        });

        // Ensure entity is pointing to this subscription
        await Entity.findByIdAndUpdate(ENTITY_ID, { activeSubscription: SUB_ID_2 });

        const result = await runSubscriptionExpiryCheck();

        assert.strictEqual(result.modifiedCount, 2, 'Should have expired 2 subscriptions');

        // Check if subscriptions are turned to expired
        const sub1 = await ActiveSubscription.findById(SUB_ID_1);
        assert.strictEqual(sub1.status, 'expired');
        const sub2 = await ActiveSubscription.findById(SUB_ID_2);
        assert.strictEqual(sub2.status, 'expired');

        // Check if references are cleared
        const user = await User.findById(USER_ID);
        assert.strictEqual(user.activeSubscription, null, 'User subscription reference should be wiped null');

        const entity = await Entity.findById(ENTITY_ID);
        assert.strictEqual(entity.activeSubscription, null, 'Entity subscription reference should be wiped null');
    });
});
