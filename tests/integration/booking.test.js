const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const Booking = require('../../src/models/booking');
const Entity = require('../../src/models/entity');
const Table = require('../../src/models/tables');
const User = require('../../src/models/user');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Booking API Integration Tests (In-Memory DB)', async (t) => {
    logger.level = 'error';

    // Global setup for the test suite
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

    // Helper to seed database per test
    async function seedDatabase(role = 'professional') {
        const user = await User.create({
            _id: USER_ID,
            name: 'Test Prof',
            email: 'prof@example.com',
            password: 'hashedTestPswd123',
            role: role === 'entity' ? 'entity_manager' : role,
            mobileNo: '9876543210'
        });

        const entity = await Entity.create({
            _id: ENTITY_ID,
            name: 'Biz Center',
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
                Sunday: { open: '00:00', close: '23:59', status: 'Open' }
            }
        });

        const table = await Table.create({
            _id: TABLE_ID,
            entity: ENTITY_ID,
            occupancy: 4,
            isAvailable: true,
            table_no: 'T1'
        });

        return { user, entity, table };
    }

    await t.test('POST /api/bookings - successful booking creation', async (t) => {
        await seedDatabase('professional');

        // Keep JWT mock to bypass auth boundary easily without needing secrets
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/bookings')
            .set('Authorization', 'Bearer fake_token')
            .send({
                user_id: USER_ID.toString(),
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 86400000).toISOString(),
                ends_at: new Date(Date.now() + 90000000).toISOString(),
                table_no: [TABLE_ID.toString()],
                no_of_guests: 2,
                payment_id: 'pay_1234567890abcd',
                total_price: 150
            });

        if (response.status !== 201) console.error('POST /api/bookings error:', response.body);

        assert.strictEqual(response.status, 201, `Expected 201, got ${response.status}`);
        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.data._id);

        // Verify it actually saved to the database
        const savedBooking = await Booking.findById(response.body.data._id);
        assert.ok(savedBooking);
        assert.strictEqual(savedBooking.entity_id.toString(), ENTITY_ID.toString());
    });

    await t.test('POST /api/bookings - blocked for entities', async (t) => {
        await seedDatabase('entity'); // Seeding user as 'entity_manager' inside seedDatabase

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'entity_manager',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/bookings')
            .set('Authorization', 'Bearer fake_token')
            .send({
                user_id: USER_ID.toString(),
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 86400000).toISOString(),
                ends_at: new Date(Date.now() + 90000000).toISOString(),
                table_no: [TABLE_ID.toString()],
                no_of_guests: 2,
                payment_id: 'pay_1234567890abcd',
                total_price: 150
            })
            .expect(403);

        assert.ok(response.body.message.toLowerCase().includes('only professionals'));
    });

    await t.test('GET /api/bookings - retrieves filtered lists', async (t) => {
        await seedDatabase('entity_manager');

        // Create a confirmed booking to test retrieval
        await Booking.create({
            user_id: USER_ID,
            entity_id: ENTITY_ID,
            booking_type: 'Day',
            booking_name: 'Individual',
            durationType: 'hourly',
            starts_at: new Date(),
            ends_at: new Date(Date.now() + 3600000),
            table_no: [TABLE_ID],
            no_of_guests: 1,
            booking_status: 'CONFIRMED',
            total_price: 150,
            payment_id: 'pay_mock'
        });

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'entity_manager',
            entity_id: ENTITY_ID.toString(),
            isOtpAuth: false
        }));

        const response = await request(app)
            .get('/api/bookings?status=CONFIRMED')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(Array.isArray(response.body.data));
        assert.strictEqual(response.body.data.length, 1);
    });
});
