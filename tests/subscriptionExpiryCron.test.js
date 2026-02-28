const test = require('node:test');
const assert = require('node:assert');
const ActiveSubscription = require('../src/models/activeSubscription');
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const logger = require('../src/utils/logger');
const { runSubscriptionExpiryCheck } = require('../src/cron/subscriptionExpiryCron');

test('Subscription Expiry Cron Job tests', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });

    await t.test('runSubscriptionExpiryCheck - expires subscriptions and clears user/entity refs', async (t) => {
        const mockSave1 = t.mock.fn(async () => { });
        const mockSave2 = t.mock.fn(async () => { });

        const dummySubs = [
            { _id: 'sub1', status: 'active', subscriberType: 'User', subscriber: 'user1', save: mockSave1 },
            { _id: 'sub2', status: 'active', subscriberType: 'Entity', subscriber: 'entity1', save: mockSave2 },
        ];

        t.mock.method(ActiveSubscription, 'find', async (query) => {
            assert.strictEqual(query.status, 'active');
            assert.ok(query.endDate.$lt instanceof Date);
            return dummySubs;
        });

        const mockUserUpdate = t.mock.method(User, 'findByIdAndUpdate', async () => { });
        const mockEntityUpdate = t.mock.method(Entity, 'findByIdAndUpdate', async () => { });

        const result = await runSubscriptionExpiryCheck();

        assert.strictEqual(result.modifiedCount, 2);

        // Ensure subs were mutated and saved
        assert.strictEqual(dummySubs[0].status, 'expired');
        assert.strictEqual(dummySubs[1].status, 'expired');
        assert.strictEqual(mockSave1.mock.callCount(), 1);
        assert.strictEqual(mockSave2.mock.callCount(), 1);

        // Ensure user ref cleared
        assert.strictEqual(mockUserUpdate.mock.callCount(), 1);
        assert.deepStrictEqual(mockUserUpdate.mock.calls[0].arguments, ['user1', { activeSubscription: null }]);

        // Ensure entity ref cleared
        assert.strictEqual(mockEntityUpdate.mock.callCount(), 1);
        assert.deepStrictEqual(mockEntityUpdate.mock.calls[0].arguments, ['entity1', { activeSubscription: null }]);
    });

    await t.test('runSubscriptionExpiryCheck - handles no subscriptions gracefully', async (t) => {
        t.mock.method(ActiveSubscription, 'find', async () => []);
        const mockUserUpdate = t.mock.method(User, 'findByIdAndUpdate', async () => { });

        const result = await runSubscriptionExpiryCheck();

        assert.strictEqual(result.modifiedCount, 0);
        assert.strictEqual(mockUserUpdate.mock.callCount(), 0);
    });
});
