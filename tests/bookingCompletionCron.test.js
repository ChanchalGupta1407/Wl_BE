const test = require('node:test');
const assert = require('node:assert');
const Booking = require('../src/models/booking');
const logger = require('../src/utils/logger');
const { runBookingCompletion } = require('../src/cron/bookingCompletionCron');

test('Booking Completion Cron Job tests', async (t) => {
    // Mock logger to avoid noisy console output during tests
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'error', () => { });

    await t.test('runBookingCompletion - successfully updates bookings', async (t) => {
        // Mock Booking.updateMany
        const mockUpdateMany = t.mock.method(Booking, 'updateMany', async (query, updateArgs) => {
            // Verify query condition is searching for ends_at < current time
            assert.strictEqual(query.booking_status, 'CONFIRMED');
            assert.ok(query.ends_at.$lt instanceof Date);

            // Verify update payload
            assert.strictEqual(updateArgs.booking_status, 'COMPLETED');

            return { modifiedCount: 3 };
        });

        const result = await runBookingCompletion();

        // Assert modified count returned by the mock
        assert.strictEqual(result.modifiedCount, 3);

        // Ensure the method was actually called
        assert.strictEqual(mockUpdateMany.mock.callCount(), 1);
    });

    await t.test('runBookingCompletion - propogates errors', async (t) => {
        const testError = new Error('Database connection failed');
        t.mock.method(Booking, 'updateMany', async () => {
            throw testError;
        });

        try {
            await runBookingCompletion();
            assert.fail('Should have thrown an error');
        } catch (error) {
            assert.strictEqual(error.message, 'Database connection failed');
        }
    });
});
