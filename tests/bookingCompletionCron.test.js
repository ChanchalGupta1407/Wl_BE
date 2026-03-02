const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Booking = require('../src/models/booking');
const Entity = require('../src/models/entity');
const User = require('../src/models/user');
const logger = require('../src/utils/logger');
const { runBookingCompletion } = require('../src/cron/bookingCompletionCron');
const dbSetup = require('./setup');

test('Booking Completion Cron Job tests (In-Memory DB)', async (t) => {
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

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Cron User',
            email: 'cron@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1231231234'
        });

        await Entity.create({
            _id: ENTITY_ID,
            name: 'Cron Entity',
            business_name: 'Biz Center',
            type: 'Workspace',
            owner: USER_ID,
            address: new mongoose.Types.ObjectId(),
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });
    }

    await t.test('runBookingCompletion - successfully updates past bookings', async (t) => {
        await seedDatabase();

        const now = new Date();
        const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);
        const threeHoursAgo = new Date(now.getTime() - 3 * 60 * 60 * 1000);
        const twoHoursFuture = new Date(now.getTime() + 2 * 60 * 60 * 1000);

        // 1. Should be completed (Past End Date, Confirmed Status)
        await Booking.create({
            user_id: USER_ID,
            entity_id: ENTITY_ID,
            booking_status: 'CONFIRMED',
            booking_name: 'Individual',
            durationType: 'hourly',
            no_of_guests: 1,
            total_price: 100,
            payment_id: 'pay_1',
            starts_at: threeHoursAgo,
            ends_at: twoHoursAgo,
            booking_type: 'Day'
        });

        // 2. Should be left alone (Future End Date)
        await Booking.create({
            user_id: USER_ID,
            entity_id: ENTITY_ID,
            booking_status: 'CONFIRMED',
            booking_name: 'Individual',
            durationType: 'hourly',
            no_of_guests: 1,
            total_price: 100,
            payment_id: 'pay_2',
            starts_at: now,
            ends_at: twoHoursFuture,
            booking_type: 'Day'
        });

        // 3. Should be left alone (Already Cancelled)
        await Booking.create({
            user_id: USER_ID,
            entity_id: ENTITY_ID,
            booking_status: 'CANCELLED',
            booking_name: 'Individual',
            durationType: 'hourly',
            no_of_guests: 1,
            total_price: 100,
            payment_id: 'pay_3',
            starts_at: threeHoursAgo,
            ends_at: twoHoursAgo,
            booking_type: 'Day'
        });

        const result = await runBookingCompletion();

        assert.strictEqual(result.modifiedCount, 1, 'Should only update the single qualified past completed booking');

        const confirmedBookings = await Booking.find({ booking_status: 'CONFIRMED' });
        assert.strictEqual(confirmedBookings.length, 1);
        assert.ok(confirmedBookings[0].ends_at > now, 'The remaining confirmed booking should be the future one');

        const completedBookings = await Booking.find({ booking_status: 'COMPLETED' });
        assert.strictEqual(completedBookings.length, 1);
        assert.ok(completedBookings[0].ends_at < now, 'The completed booking should be the past one');
    });
});
