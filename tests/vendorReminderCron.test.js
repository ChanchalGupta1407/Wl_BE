const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Entity = require('../src/models/entity');
const User = require('../src/models/user');
const notificationService = require('../src/services/notificationService');
const logger = require('../src/utils/logger');
const { runVendorPaymentReminder } = require('../src/cron/vendorPaymentReminderCron');
const dbSetup = require('./setup');

test('Vendor Payment Reminder Cron tests (In-Memory DB)', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });
    t.mock.method(logger, 'warn', () => { });

    t.before(async () => {
        await dbSetup.connect();
    });

    t.afterEach(async () => {
        await dbSetup.clearDatabase();
    });

    t.after(async () => {
        await dbSetup.closeDatabase();
    });

    await t.test('runVendorPaymentReminder - notifies admin about Weekly entities with balance', async (t) => {
        const adminId = new mongoose.Types.ObjectId();
        await User.create({
            _id: adminId,
            name: 'Admin User',
            email: 'admin@workleisure.in',
            password: 'password123',
            role: 'admin'
        });

        // 1. Entity: Weekly + Positive Balance (Should be included)
        await Entity.create({
            name: 'Weekly Cafe',
            walletBalance: 10000, // ₹100
            cashoutFrequency: 'Weekly',
            status: 'Open',
            activity_status: 'Active',
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });

        // 2. Entity: Monthly + Positive Balance (Should be ignored)
        await Entity.create({
            name: 'Monthly Hub',
            walletBalance: 20000,
            cashoutFrequency: 'Monthly',
            status: 'Open',
            activity_status: 'Active',
            location: { type: 'Point', coordinates: [77.124, 28.457] }
        });

        // 3. Entity: Weekly + Zero Balance (Should be ignored)
        await Entity.create({
            name: 'Empty Bistro',
            walletBalance: 0,
            cashoutFrequency: 'Weekly',
            status: 'Open',
            activity_status: 'Active',
            location: { type: 'Point', coordinates: [77.125, 28.458] }
        });

        const mockNotify = t.mock.method(notificationService, 'createAndQueueNotification', async () => { return { _id: new mongoose.Types.ObjectId() }; });

        const result = await runVendorPaymentReminder();

        assert.strictEqual(result.entitiesCount, 1, 'Should find 1 entity needing payment');
        assert.strictEqual(result.notifiedCount, 1, 'Should notify 1 admin');

        assert.strictEqual(mockNotify.mock.callCount(), 1);
        const callArgs = mockNotify.mock.calls[0].arguments;
        assert.strictEqual(callArgs[0].toString(), adminId.toString());
        assert.ok(callArgs[3].message.includes('Weekly Cafe'), 'Message should contain the entity name');
        assert.ok(callArgs[3].message.includes('₹100.00'), 'Message should contain the balance in rupees');
    });
});
