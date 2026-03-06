const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const CreditPoint = require('../src/models/creditpoint');
const User = require('../src/models/user');
const notificationService = require('../src/services/notificationService');
const logger = require('../src/utils/logger');
const { runCreditExpiryCheck } = require('../src/cron/creditExpiryCron');
const dbSetup = require('./setup');

test('Credit Point Expiry Role-Based tests (In-Memory DB)', async (t) => {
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

    await t.test('runCreditExpiryCheck - expires PROFESSIONAL credits but NOT ENTITY_MANAGER credits', async (t) => {
        const professionalId = new mongoose.Types.ObjectId();
        const entityManagerId = new mongoose.Types.ObjectId();

        await User.create([
            {
                _id: professionalId,
                name: 'Professional User',
                email: 'prof@example.com',
                password: 'password123',
                role: 'professional'
            },
            {
                _id: entityManagerId,
                name: 'Entity Manager User',
                email: 'entity@example.com',
                password: 'password123',
                role: 'entity_manager'
            }
        ]);

        const now = new Date();
        const pastDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000); // 2 days ago

        // 1. Professional Credit (Should expire)
        await CreditPoint.create({
            userId: professionalId,
            points: 100,
            amount: 100,
            status: 'ACTIVE',
            expiryDate: pastDate
        });

        // 2. Entity Manager Credit (Should NOT expire)
        await CreditPoint.create({
            userId: entityManagerId,
            points: 500,
            amount: 500,
            status: 'ACTIVE',
            expiryDate: pastDate
        });

        const mockNotify = t.mock.method(notificationService, 'createAndQueueNotification', async () => { });

        const result = await runCreditExpiryCheck();

        assert.strictEqual(result.expiredCount, 1, 'Only 1 credit should be marked as EXPIRED');

        const profCredit = await CreditPoint.findOne({ userId: professionalId });
        assert.strictEqual(profCredit.status, 'EXPIRED', 'Professional credit should be EXPIRED');

        const entCredit = await CreditPoint.findOne({ userId: entityManagerId });
        assert.strictEqual(entCredit.status, 'ACTIVE', 'Entity Manager credit should still be ACTIVE');
    });
});
