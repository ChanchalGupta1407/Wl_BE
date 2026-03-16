const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const notificationHelper = require('../src/helper/notificationHelper');

const { addBooking } = require('../src/controllers/booking');
const { getAvailableTables } = require('../src/controllers/tables');
const Booking = require('../src/models/booking');
const Table = require('../src/models/tables');
const Entity = require('../src/models/entity');
const User = require('../src/models/user');
const ActiveSubscription = require('../src/models/activeSubscription');
const pricingService = require('../src/services/pricingService');
const logger = require('../src/utils/logger');
const dbSetup = require('./setup');

const createMockRes = (resolve) => {
    const res = {};
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (data) => {
        res.responseData = data;
        if (resolve) resolve({ ...data, statusCode: res.statusCode });
        return res;
    };
    res.send = (data) => {
        res.responseData = data;
        if (resolve) resolve({ ...data, statusCode: res.statusCode });
        return res;
    };
    return res;
};

test('Booking Concurrency and Table Availability Tests (Real DB)', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'error';

    // Mock notification helper globally for this suite to avoid side effects
    t.mock.method(notificationHelper, 'createBookingNotification', async () => { });
    t.mock.method(notificationHelper, 'notifyBookingStatusChange', async () => { });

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
    const TABLE_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Test Prof',
            email: 'prof@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '9876543210'
        });

        await Entity.create({
            _id: ENTITY_ID,
            name: 'Biz Center',
            business_name: 'Biz Center',
            allowIndividualBooking: true,
            address: new mongoose.Types.ObjectId(),
            city: 'Metro',
            state: 'State',
            type: 'Cafe',
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] },
            weeklyAvailability: {
                Monday: { open: '00:00', close: '23:59', status: 'Open' },
                Tuesday: { open: '00:00', close: '23:59', status: 'Open' },
                Wednesday: { open: '00:00', close: '23:59', status: 'Open' },
                Thursday: { open: '00:00', close: '23:59', status: 'Open' },
                Friday: { open: '00:00', close: '23:59', status: 'Open' },
                Saturday: { open: '00:00', close: '23:59', status: 'Open' },
                Sunday: { open: '00:00', close: '23:59', status: 'Open' },
            }
        });

        await Table.create({
            _id: TABLE_ID,
            entity: ENTITY_ID,
            occupancy: 4,
            isAvailable: true,
            table_no: 'T1'
        });
    }

    await t.test('addBooking - serializes concurrent requests using real transactions', async (t) => {
        await seedDatabase();

        // Partially mock pricing service and subscriptions
        t.mock.method(ActiveSubscription, 'find', () => ({
            populate: () => ({ sort: async () => [] })
        }));
        t.mock.method(pricingService, 'calculateFinalBookingPrice', async () => ({
            finalAmount: 150,
            activeSubscription: null,
            paymentStatus: 'PAID',
            paymentId: 'pay_1234567890abcd',
            basePrice: 150
        }));

        const startsAt = new Date(Date.now() + 60 * 60 * 1000);
        const endsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

        const req = {
            user: { role: 'professional', user_id: USER_ID.toHexString() },
            body: {
                user_id: USER_ID.toHexString(),
                entity_id: ENTITY_ID.toHexString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                starts_at: startsAt.toISOString(),
                ends_at: endsAt.toISOString(),
                table_no: [TABLE_ID.toHexString()],
                no_of_guests: 1,
                payment_id: 'pay_1234567890abcd',
                total_price: 150,
                payment_status: 'PAID',
                durationType: 'hourly',
            }
        };

        // Fire two identical requests simultaneously to trigger real concurrency
        const results = await Promise.all([
            new Promise(resolve => addBooking(req, createMockRes(resolve), (err) => resolve({ success: false, statusCode: 500, message: err.message }))),
            new Promise(resolve => addBooking(req, createMockRes(resolve), (err) => resolve({ success: false, statusCode: 500, message: err.message })))
        ]);

        const success = results.find(r => r.success === true);
        const conflict = results.find(r => r.success === false && r.statusCode === 409);

        assert.ok(success, 'One request should succeed');
        assert.ok(conflict, 'One request should fail due to conflict (409)');
        assert.strictEqual(conflict.message, 'Selected table is already booked for this time slot');
        
        const count = await Booking.countDocuments({});
        assert.strictEqual(count, 1, 'Only one booking should be saved');
    });

    await t.test('getAvailableTables - correctly calculates availability from real records', async (t) => {
        await seedDatabase();

        // Create a second table
        const table2Id = new mongoose.Types.ObjectId();
        await Table.create({
            _id: table2Id,
            entity: ENTITY_ID,
            occupancy: 2,
            isAvailable: true,
            table_no: 'T2'
        });

        // Create a confirmed booking to block Table 1
        const startsAt = new Date('2025-12-01T10:00:00Z');
        const endsAt = new Date('2025-12-01T12:00:00Z');

        await Booking.create({
            user_id: USER_ID,
            entity_id: ENTITY_ID,
            booking_type: 'Day',
            booking_name: 'Individual',
            durationType: 'hourly',
            starts_at: startsAt,
            ends_at: endsAt,
            table_no: [TABLE_ID],
            no_of_guests: 1,
            booking_status: 'CONFIRMED',
            total_price: 150,
            payment_id: 'pay_mock',
            payment_status: 'PAID'
        });

        const req = {
            params: { entityId: ENTITY_ID.toHexString() },
            query: { startDateIso: startsAt.toISOString(), endDateIso: endsAt.toISOString() }
        };

        const resData = await new Promise(resolve => getAvailableTables(req, createMockRes(resolve), (err) => resolve({ success: false, message: err.message })));

        assert.strictEqual(resData.availableTables.length, 1, 'Only Table 2 should be available');
        assert.strictEqual(resData.availableTables[0].table_no, 'T2');
        assert.strictEqual(resData.bookedTablesCount, 1);
    });
});
