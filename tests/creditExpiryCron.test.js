const test = require('node:test');
const assert = require('node:assert');
const CreditPoint = require('../src/models/creditpoint');
const notificationService = require('../src/services/notificationService');
const logger = require('../src/utils/logger');
const { runCreditExpiryCheck } = require('../src/cron/creditExpiryCron');

test('Credit Point Expiry Cron Job tests', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });

    await t.test('runCreditExpiryCheck - sends warnings and bulk expires passed credits', async (t) => {
        const mockSave1 = t.mock.fn(async () => { });

        const dummyCredits = [
            { _id: 'cred1', points: 100, expiryDate: new Date(), userId: { _id: 'user1' }, expiryWarningSent: false, save: mockSave1 }
        ];

        // Mock Find for warnings
        t.mock.method(CreditPoint, 'find', (query) => {
            assert.strictEqual(query.status, 'ACTIVE');
            assert.strictEqual(query.expiryWarningSent, false);
            return {
                populate: async () => dummyCredits
            };
        });

        // Mock Notification Service
        const mockNotify = t.mock.method(notificationService, 'createAndQueueNotification', async () => { });

        // Mock UpdateMany for expirations
        const mockUpdateMany = t.mock.method(CreditPoint, 'updateMany', async (query, update) => {
            assert.strictEqual(query.status, 'ACTIVE');
            assert.ok(query.expiryDate.$lt instanceof Date);
            assert.strictEqual(update.$set.status, 'EXPIRED');
            return { modifiedCount: 5 };
        });

        const result = await runCreditExpiryCheck();

        assert.strictEqual(result.expiringCount, 1);
        assert.strictEqual(result.expiredCount, 5);

        // Warning was sent and saved
        assert.strictEqual(mockNotify.mock.callCount(), 1);
        // Verify userId arg passed correctly to notification
        assert.strictEqual(mockNotify.mock.calls[0].arguments[0], 'user1');
        assert.strictEqual(dummyCredits[0].expiryWarningSent, true);
        assert.strictEqual(mockSave1.mock.callCount(), 1);

        assert.strictEqual(mockUpdateMany.mock.callCount(), 1);
    });
});
