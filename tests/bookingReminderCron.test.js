const test = require('node:test');
const assert = require('node:assert');
const Booking = require('../src/models/booking');
const notificationHelper = require('../src/helper/notificationHelper');
const logger = require('../src/utils/logger');
const { runBookingReminder } = require('../src/cron/bookingReminderCron');

test('Booking Reminder Cron Job tests', async (t) => {
    // Mock logger to avoid noisy console output during tests
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });

    await t.test('runBookingReminder - successfully sends reminders and saves booking', async (t) => {
        // Create a mock save method that we can spy on
        const mockSave = t.mock.fn(async () => { });

        // Create dummy booking records
        const dummyBookings = [
            { _id: 'booking1', isReminderSent: false, save: mockSave },
            { _id: 'booking2', isReminderSent: false, save: mockSave }
        ];

        // Mock Booking.find() to return an object with a populate method
        const mockFind = t.mock.method(Booking, 'find', (query) => {
            // Verify query bounds bounds
            assert.strictEqual(query.booking_status, 'CONFIRMED');
            assert.ok(query.starts_at.$gte instanceof Date);
            assert.ok(query.starts_at.$lte instanceof Date);
            assert.strictEqual(query.isReminderSent.$ne, true);

            return {
                populate: () => Promise.resolve(dummyBookings)
            };
        });

        // Mock notificationHelper.sendBookingReminder
        const mockSendReminder = t.mock.method(notificationHelper, 'sendBookingReminder', async () => { });

        const resultCount = await runBookingReminder();

        assert.strictEqual(resultCount, 2);
        assert.strictEqual(mockSendReminder.mock.callCount(), 2);
        assert.strictEqual(mockSave.mock.callCount(), 2);

        // Verify state was mutated
        assert.strictEqual(dummyBookings[0].isReminderSent, true);
        assert.strictEqual(dummyBookings[1].isReminderSent, true);
    });

    await t.test('runBookingReminder - handles empty results', async (t) => {
        t.mock.method(Booking, 'find', () => ({
            populate: () => Promise.resolve([])
        }));

        const mockSendReminder = t.mock.method(notificationHelper, 'sendBookingReminder', async () => { });

        const resultCount = await runBookingReminder();

        assert.strictEqual(resultCount, 0);
        assert.strictEqual(mockSendReminder.mock.callCount(), 0);
    });

    await t.test('runBookingReminder - handles individual reminder failure without crashing loop', async (t) => {
        const mockSave = t.mock.fn(async () => { });

        const dummyBookings = [
            { _id: 'booking1', isReminderSent: false, save: mockSave },
            { _id: 'booking2', isReminderSent: false, save: mockSave }
        ];

        t.mock.method(Booking, 'find', () => ({
            populate: () => Promise.resolve(dummyBookings)
        }));

        // Mock notificationHelper.sendBookingReminder to throw on first call
        let callCount = 0;
        const mockSendReminder = t.mock.method(notificationHelper, 'sendBookingReminder', async () => {
            callCount++;
            if (callCount === 1) throw new Error('Email failed');
        });

        const resultCount = await runBookingReminder();

        // Should still process both elements and return count 2
        assert.strictEqual(resultCount, 2);
        assert.strictEqual(mockSendReminder.mock.callCount(), 2);

        // Save should only be called for the second booking, since the first failed before save()
        assert.strictEqual(mockSave.mock.callCount(), 1);

        assert.strictEqual(dummyBookings[0].isReminderSent, false); // Didn't save
        assert.strictEqual(dummyBookings[1].isReminderSent, true);  // Did save
    });
});
