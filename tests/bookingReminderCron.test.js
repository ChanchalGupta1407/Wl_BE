const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Booking = require('../src/models/booking');
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const notificationHelper = require('../src/helper/notificationHelper');
const logger = require('../src/utils/logger');
const { runBookingReminder } = require('../src/cron/bookingReminderCron');
const dbSetup = require('./setup');

test('Booking Reminder Cron Job tests (Integration)', async (t) => {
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

    await t.test('runBookingReminder - successfully sends reminders for starting and ending soon', async (t) => {
        const userId = new mongoose.Types.ObjectId();
        const ownerId = new mongoose.Types.ObjectId();

        await User.create({
            _id: userId,
            name: 'Test Consumer',
            email: 'consumer@example.com',
            password: 'password123',
            role: 'professional'
        });

        const entity = await Entity.create({
            name: 'Test Cafe',
            owner: ownerId,
            location: { type: 'Point', coordinates: [77.123, 28.456] },
            status: 'Open',
            activity_status: 'Active'
        });

        const now = new Date();

        // 1. Starting soon (15 mins from now)
        const startsIn15 = new Date(now.getTime() + 15 * 60 * 1000);
        await Booking.create({
            user_id: userId,
            entity_id: entity._id,
            booking_status: 'CONFIRMED',
            booking_name: 'Individual',
            booking_type: 'Day',
            starts_at: startsIn15,
            ends_at: new Date(startsIn15.getTime() + 60 * 60 * 1000),
            isReminderSent: false,
            durationType: 'hourly',
            total_price: 15000,
            payment_id: 'pay_test_1',
            no_of_guests: 1
        });

        // 2. Ending soon (30 mins from now)
        const endsIn30 = new Date(now.getTime() + 30 * 60 * 1000);
        await Booking.create({
            user_id: userId,
            entity_id: entity._id,
            booking_status: 'CONFIRMED',
            booking_name: 'Individual',
            booking_type: 'Day',
            starts_at: new Date(endsIn30.getTime() - 60 * 60 * 1000),
            ends_at: endsIn30,
            isEndReminderSent: false,
            durationType: 'hourly',
            total_price: 15000,
            payment_id: 'pay_test_2',
            no_of_guests: 1
        });

        // 3. Far away (Should be ignored)
        await Booking.create({
            user_id: userId,
            entity_id: entity._id,
            booking_status: 'CONFIRMED',
            booking_name: 'Individual',
            booking_type: 'Day',
            starts_at: new Date(now.getTime() + 2 * 60 * 60 * 1000),
            ends_at: new Date(now.getTime() + 3 * 60 * 60 * 1000),
            isReminderSent: false,
            durationType: 'hourly',
            total_price: 15000,
            payment_id: 'pay_test_3',
            no_of_guests: 1
        });

        // Mock side effects (external services only)
        const mockSendReminder = t.mock.method(notificationHelper, 'sendBookingReminder', async () => { });

        const resultCount = await runBookingReminder();

        assert.strictEqual(resultCount, 2, 'Should have processed 1 start reminder and 1 end reminder');
        assert.strictEqual(mockSendReminder.mock.callCount(), 1, 'Only starting soon gets an email/push via notificationHelper');

        // Verify state update in DB
        const startBooking = await Booking.findOne({ payment_id: 'pay_test_1' });
        assert.strictEqual(startBooking.isReminderSent, true);

        const endBooking = await Booking.findOne({ payment_id: 'pay_test_2' });
        assert.strictEqual(endBooking.isEndReminderSent, true);
    });

    await t.test('runBookingReminder - handles individual reminder failure without crashing loop', async (t) => {
        const userId = new mongoose.Types.ObjectId();
        const entity = await Entity.create({
            name: 'Fail Cafe',
            location: { type: 'Point', coordinates: [77.123, 28.456] },
            status: 'Open',
            activity_status: 'Active'
        });

        const now = new Date();
        const startsIn15 = new Date(now.getTime() + 15 * 60 * 1000);

        await Booking.create([
            {
                user_id: userId,
                entity_id: entity._id,
                booking_status: 'CONFIRMED',
                booking_name: 'Individual',
                booking_type: 'Day',
                starts_at: startsIn15,
                ends_at: new Date(startsIn15.getTime() + 60 * 60 * 1000),
                isReminderSent: false,
                durationType: 'hourly',
                total_price: 15000,
                payment_id: 'pay_fail_1',
                no_of_guests: 1
            },
            {
                user_id: userId,
                entity_id: entity._id,
                booking_status: 'CONFIRMED',
                booking_name: 'Individual',
                booking_type: 'Day',
                starts_at: new Date(startsIn15.getTime() + 1000),
                ends_at: new Date(startsIn15.getTime() + 60 * 60 * 1000),
                isReminderSent: false,
                durationType: 'hourly',
                total_price: 15000,
                payment_id: 'pay_fail_2',
                no_of_guests: 1
            }
        ]);

        let callCount = 0;
        t.mock.method(notificationHelper, 'sendBookingReminder', async () => {
            callCount++;
            if (callCount === 1) throw new Error('Simulated failure');
        });

        const resultCount = await runBookingReminder();

        assert.strictEqual(resultCount, 2, 'Should process both bookings');

        const b1 = await Booking.findOne({ payment_id: 'pay_fail_1' });
        const b2 = await Booking.findOne({ payment_id: 'pay_fail_2' });

        // One should have failed, one should have succeeded
        const failedOne = !b1.isReminderSent || !b2.isReminderSent;
        const passedOne = b1.isReminderSent || b2.isReminderSent;
        assert.ok(failedOne, 'At least one booking should have failed to save reminder flag');
        assert.ok(passedOne, 'At least one booking should have succeeded');
    });
});
