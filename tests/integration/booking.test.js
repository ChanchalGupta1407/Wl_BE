const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Booking = require('../../src/models/booking');
const Entity = require('../../src/models/entity');
const Table = require('../../src/models/tables');
const User = require('../../src/models/user');
const ActiveSubscription = require('../../src/models/activeSubscription');
const CreditPoint = require('../../src/models/creditpoint');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('Booking API Integration Tests', async (t) => {
    logger.level = 'error';

    const USER_ID = '111111111111111111111111';
    const ENTITY_ID = '222222222222222222222222';
    const TABLE_ID = '333333333333333333333333';
    const BOOKING_ID = '444444444444444444444444';

    const mockUser = {
        _id: USER_ID,
        name: 'Test Prof',
        email: 'prof@example.com',
        role: 'professional',
        save: async function () { return this; }
    };

    const mockQuery = (data) => ({
        select: function () { return this; },
        populate: function () { return this; },
        lean: function () { return this; },
        session: function () { return this; },
        sort: function () { return this; },
        limit: function () { return this; },
        skip: function () { return this; },
        exec: async function () { return data; },
        then: function (resolve) { return resolve(data); }
    });

    // Global mocks
    t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID,
        role: 'professional',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => mockQuery(mockUser));
    t.mock.method(User, 'findOne', () => mockQuery(mockUser));
    t.mock.method(Entity, 'findById', () => mockQuery({ _id: ENTITY_ID, name: 'Biz', allowIndividualBooking: true }));
    t.mock.method(Table, 'find', () => mockQuery([{ _id: TABLE_ID }]));
    t.mock.method(Table, 'updateMany', () => mockQuery({}));
    t.mock.method(Booking, 'findOne', () => mockQuery(null)); // Default to null for no conflicts
    t.mock.method(Booking, 'find', () => mockQuery([{ _id: BOOKING_ID, status: 'CONFIRMED' }]));
    t.mock.method(Booking, 'findById', () => mockQuery({ _id: BOOKING_ID, status: 'CONFIRMED', user_id: USER_ID }));
    t.mock.method(Booking, 'countDocuments', async () => 1);
    t.mock.method(Booking.prototype, 'save', async function () { this._id = BOOKING_ID; return this; });
    t.mock.method(ActiveSubscription, 'find', () => mockQuery([])); // Mock ActiveSubscription to prevent timeout
    t.mock.method(mongoose, 'startSession', async () => ({
        startTransaction: () => { },
        commitTransaction: async () => { },
        abortTransaction: async () => { },
        endSession: () => { }
    }));
    t.mock.method(CreditPoint, 'create', async () => []);

    await t.test('POST /api/bookings - successful booking creation', async (t) => {
        const response = await request(app)
            .post('/api/bookings')
            .set('Authorization', 'Bearer fake_token')
            .send({
                user_id: USER_ID,
                entity_id: ENTITY_ID,
                booking_type: 'Day',
                starts_at: new Date(Date.now() + 86400000).toISOString(),
                ends_at: new Date(Date.now() + 90000000).toISOString(),
                table_no: [TABLE_ID],
                no_of_guests: 2,
                payment_id: 'pay_1234567890abcd',
                paid_amount: 150
            });

        if (response.status !== 201) console.log('POST /api/bookings error:', response.body);

        assert.strictEqual(response.status, 201, `Expected 201, got ${response.status}`);
        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.data._id);
    });

    await t.test('POST /api/bookings - blocked for entities', async (t) => {
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'entity', // Not professional
            isOtpAuth: false
        }));

        // Mock User to return entity role
        t.mock.method(User, 'findById', () => mockQuery({ ...mockUser, role: 'entity' }));

        const response = await request(app)
            .post('/api/bookings')
            .set('Authorization', 'Bearer fake_token')
            .send({
                user_id: USER_ID,
                entity_id: ENTITY_ID,
                booking_type: 'Day',
                starts_at: new Date(Date.now() + 86400000).toISOString(),
                ends_at: new Date(Date.now() + 90000000).toISOString()
            })
            .expect(403);

        assert.ok(response.body.message.toLowerCase().includes('only professionals'));

        // Restore role
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'professional',
            isOtpAuth: false
        }));
        // Restore User mock
        t.mock.method(User, 'findById', () => mockQuery(mockUser));
    });

    await t.test('GET /api/bookings - retrieves filtered lists', async (t) => {
        // filterBookings expects entity/entity_manager role
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'entity_manager',
            entity_id: ENTITY_ID,
            isOtpAuth: false
        }));

        // Mock User to return entity_manager role
        t.mock.method(User, 'findById', () => mockQuery({ ...mockUser, role: 'entity_manager' }));

        const response = await request(app)
            .get('/api/bookings?status=CONFIRMED')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);

        // Restore role
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'professional',
            isOtpAuth: false
        }));
        // Restore User mock
        t.mock.method(User, 'findById', () => mockQuery(mockUser));
    });

    await t.test('GET /api/bookings/:bookingId - access check', async (t) => {
        // Override Booking.findOne for validateBookingAccess middleware
        t.mock.method(Booking, 'findOne', () => mockQuery({ _id: BOOKING_ID, user_id: USER_ID }));

        const response = await request(app)
            .get(`/api/bookings/${BOOKING_ID}`)
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);

        // Restore default mock
        t.mock.method(Booking, 'findOne', () => mockQuery(null));
    });
});
