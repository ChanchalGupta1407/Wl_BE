const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const CreditPoint = require('../src/models/creditpoint');
const User = require('../src/models/user');
const notificationService = require('../src/services/notificationService');
const logger = require('../src/utils/logger');
const { runCreditExpiryCheck } = require('../src/cron/creditExpiryCron');
const dbSetup = require('./setup');

test('Credit Point Expiry Cron Job tests (In-Memory DB)', async (t) => {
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

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Credit Expiry User',
            email: 'creditexpire@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1111111111'
        });
    }

    await t.test('runCreditExpiryCheck - sends warnings and bulk expires passed credits', async (t) => {
        await seedDatabase();

        const now = new Date();
        const twelveHoursFromNow = new Date(now.getTime() + 12 * 60 * 60 * 1000); // Should trigger warning (< 24 hours)
        const twoDaysFromNow = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000); // Should be ignored (> 24 hours)
        const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000); // Should be expired

        // 1. Point that needs a warning (Active, expires soon, warning not sent)
        await CreditPoint.create({
            userId: USER_ID,
            points: 100,
            amount: 100,
            redeemedPoints: 0,
            source: 'Admin',
            status: 'ACTIVE',
            expiryDate: twelveHoursFromNow,
            expiryWarningSent: false
        });

        // 2. Point that is completely fine (Active, expires far future)
        await CreditPoint.create({
            userId: USER_ID,
            points: 50,
            amount: 50,
            redeemedPoints: 0,
            source: 'Admin',
            status: 'ACTIVE',
            expiryDate: twoDaysFromNow,
            expiryWarningSent: false
        });

        // 3. Point that is already expired but state not updated yet
        await CreditPoint.create({
            userId: USER_ID,
            points: 200,
            amount: 200,
            redeemedPoints: 0,
            source: 'Admin',
            status: 'ACTIVE',
            expiryDate: twoDaysAgo,
            expiryWarningSent: true // warning already sent before
        });

        const mockNotify = t.mock.method(notificationService, 'createAndQueueNotification', async () => { });

        const result = await runCreditExpiryCheck();

        assert.strictEqual(result.expiringCount, 1, 'Should find 1 credit needing warning');
        assert.strictEqual(result.expiredCount, 1, 'Should find 1 credit needing expiration update');

        // Verify Warning Service triggered correctly
        assert.strictEqual(mockNotify.mock.callCount(), 1);
        assert.strictEqual(mockNotify.mock.calls[0].arguments[0].toString(), USER_ID.toString());

        // Verify DB updates
        const updatedCredits = await CreditPoint.find({ userId: USER_ID });

        const warningCredit = updatedCredits.find(c => c.points === 100);
        assert.strictEqual(warningCredit.expiryWarningSent, true, 'Warning flag should have flipped');
        assert.strictEqual(warningCredit.status, 'ACTIVE');

        const safeCredit = updatedCredits.find(c => c.points === 50);
        assert.strictEqual(safeCredit.expiryWarningSent, false);
        assert.strictEqual(safeCredit.status, 'ACTIVE');

        const expiredCredit = updatedCredits.find(c => c.points === 200);
        assert.strictEqual(expiredCredit.status, 'EXPIRED');
    });
});
