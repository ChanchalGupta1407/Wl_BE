const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const notificationHelper = require('../src/helper/notificationHelper');
// Mutate cache before booking.js destructures it
notificationHelper.createBookingNotification = async () => { };

const { addBooking } = require('../src/controllers/booking');
const { getAvailableTables } = require('../src/controllers/tables');
const Booking = require('../src/models/booking');
const Table = require('../src/models/tables');
const Entity = require('../src/models/entity');
const PromoCode = require('../src/models/promoCodes');
const CreditPoint = require('../src/models/creditpoint');
const User = require('../src/models/user');
const ActiveSubscription = require('../src/models/activeSubscription');
const pricingService = require('../src/services/pricingService');
const logger = require('../src/utils/logger');

const createMockRes = (resolve) => {
    const res = {};
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (data) => {
        res.responseData = data;
        if (resolve) resolve(data);
        return res;
    };
    res.send = (data) => {
        res.responseData = data;
        if (resolve) resolve(data);
        return res;
    };
    return res;
};

test('Booking Concurrency and Table Availability Tests', async (t) => {
    const mockUserId = new mongoose.Types.ObjectId().toHexString();
    const mockEntityId = new mongoose.Types.ObjectId().toHexString();
    const mockTableId = new mongoose.Types.ObjectId().toHexString();

    logger.level = process.env.LOG_LEVEL || 'error';

    await t.test('addBooking - applies pessimistic lock on table before checking overlap', async (t) => {
        // Mock dependencies
        const mockEntity = {
            _id: mockEntityId,
            allowIndividualBooking: true,
            owner: { _id: mockUserId, name: 'Owner' },
            business_name: 'Biz'
        };
        const mockQuery = {
            ...mockEntity,
            select: function () { return this; },
            populate: function () { return mockEntity; },
            session: function () { return this; },
            lean: function () { return { name: 'Cust' }; }
        };
        t.mock.method(Entity, 'findById', () => mockQuery);
        t.mock.method(User, 'findById', () => mockQuery);
        t.mock.method(ActiveSubscription, 'find', () => ({ populate: async () => [] }));

        const pricingResult = {
            finalAmount: 150,
            activeSubscription: null,
            paymentStatus: 'pending',
            paymentId: 'pay_1234567890ABCD',
            basePrice: 150
        };
        t.mock.method(pricingService, 'calculateFinalBookingPrice', async () => pricingResult);

        // Track order of operations
        const operations = [];

        const mockSession = {
            startTransaction: () => { },
            commitTransaction: () => { },
            abortTransaction: () => { },
            endSession: () => { },
            withTransaction: async function (fn) { return await fn(this); }
        };

        t.mock.method(mongoose, 'startSession', async () => mockSession);

        t.mock.method(Table, 'updateMany', async () => {
            operations.push('TABLE_LOCK_ACQUIRED');
        });

        t.mock.method(Booking, 'findOne', () => ({
            session: async () => { operations.push('BOOKING_OVERLAP_CHECKED'); return null; }
        }));

        t.mock.method(Booking.prototype, 'save', async () => { });
        t.mock.method(CreditPoint, 'create', async () => { });

        t.mock.method(Booking, 'findById', () => ({
            populate: function () { return this; },
            lean: async function () { return { entity_id: { owner: mockUserId, business_name: 'Biz' } }; }
        }));

        const startsAt = new Date(Date.now() + 60 * 60 * 1000);
        const endsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

        const req = {
            user: { role: 'professional', user_id: mockUserId },
            body: {
                user_id: mockUserId,
                entity_id: mockEntityId,
                booking_type: 'Day',
                booking_name: 'Individual',
                starts_at: startsAt.toISOString(),
                ends_at: endsAt.toISOString(),
                table_no: [mockTableId],
                no_of_guests: 1,
                payment_id: 'pay_1234567890ABCD',
                total_price: 150,
                payment_status: 'pending',
                durationType: 'hourly',
            }
        };

        await new Promise((resolve, reject) => {
            const res = createMockRes(resolve);
            addBooking(req, res, (err) => err ? reject(err) : resolve());
        }).then((data) => {
            assert.deepStrictEqual(operations, ['TABLE_LOCK_ACQUIRED', 'BOOKING_OVERLAP_CHECKED']);
            assert.strictEqual(data.success, true);
        });
    });

    await t.test('addBooking - aborts transaction if overlap detected', async (t) => {
        const mockEntity = { _id: mockEntityId, allowIndividualBooking: true };
        const mockQuery = {
            ...mockEntity,
            select: function () { return this; },
            populate: function () { return mockEntity; },
            session: function () { return this; },
            lean: function () { return { name: 'Cust' }; }
        };
        t.mock.method(Entity, 'findById', () => mockQuery);
        t.mock.method(User, 'findById', () => mockQuery);
        t.mock.method(ActiveSubscription, 'find', () => ({ populate: async () => [] }));

        const pricingResult = { finalAmount: 150, activeSubscription: null, paymentStatus: 'pending', paymentId: 'pay_1234567890ABCD', basePrice: 150 };
        t.mock.method(pricingService, 'calculateFinalBookingPrice', async () => pricingResult);

        let aborted = false;
        const mockSession = {
            startTransaction: () => { },
            commitTransaction: () => { },
            abortTransaction: () => { aborted = true; },
            endSession: () => { },
        };
        t.mock.method(mongoose, 'startSession', async () => mockSession);

        t.mock.method(Table, 'updateMany', () => ({ session: async () => { } }));

        // Overlap detected!
        t.mock.method(Booking, 'findOne', () => ({
            session: async () => ({ _id: 'conflicting_booking_id' })
        }));

        const startsAt = new Date(Date.now() + 60 * 60 * 1000);
        const endsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

        const req = {
            user: { role: 'professional', user_id: mockUserId },
            body: {
                user_id: mockUserId,
                entity_id: mockEntityId,
                booking_type: 'Day',
                booking_name: 'Individual',
                starts_at: startsAt.toISOString(),
                ends_at: endsAt.toISOString(),
                table_no: [mockTableId],
                no_of_guests: 1,
                payment_id: 'pay_1234567890ABCD',
                total_price: 150,
                payment_status: 'pending',
                durationType: 'hourly',
            }
        };

        await new Promise((resolve, reject) => {
            const res = createMockRes(resolve);
            addBooking(req, res, (err) => err ? reject(err) : resolve());
        }).then((data) => {
            assert.strictEqual(aborted, true);
            assert.strictEqual(data.success, false);
            assert.strictEqual(data.message, 'Selected table is already booked for this time slot');
        });
    });

    await t.test('getAvailableTables - excludes tables that are booked for the overlapping time', async (t) => {
        const mockAllTables = [
            { _id: new mongoose.Types.ObjectId('000000000000000000000001'), table_no: 'T1', occupancy: 2, isAvailable: true },
            { _id: new mongoose.Types.ObjectId('000000000000000000000002'), table_no: 'T2', occupancy: 4, isAvailable: true },
            { _id: new mongoose.Types.ObjectId('000000000000000000000003'), table_no: 'T3', occupancy: 6, isAvailable: true },
        ];
        t.mock.method(Table, 'find', async () => mockAllTables);

        const mockBookedTables = [
            { table_no: ['000000000000000000000002'] }
        ];

        t.mock.method(Booking, 'find', () => ({
            select: async () => mockBookedTables
        }));

        const req = {
            params: { entityId: mockEntityId },
            query: { date: '2025-12-01', startTime: '10:00', endTime: '12:00' }
        };

        await new Promise((resolve, reject) => {
            const res = createMockRes(resolve);
            getAvailableTables(req, res, (err) => err ? reject(err) : resolve());
        }).then((data) => {
            assert.strictEqual(data.availableTables.length, 2);
            assert.strictEqual(data.availableTables[0].table_no, 'T1');
            assert.strictEqual(data.availableTables[1].table_no, 'T3');
            assert.strictEqual(data.availableSeats, 8); // 2 + 6
            assert.strictEqual(data.bookedTablesCount, 1);
        });
    });
});
