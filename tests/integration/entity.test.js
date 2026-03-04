const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../../src/models/user');
const Entity = require('../../src/models/entity');
const Table = require('../../src/models/tables');
const Notification = require('../../src/models/notification');

const validationHelpers = require('../../src/utils/validationHelpers');
const notificationService = require('../../src/services/notificationService');

const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Entity API Integration Tests (In-Memory DB)', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'error';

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

    const MANAGER_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: MANAGER_ID,
            name: 'Test Entity Manager',
            email: 'manager@example.com',
            password: 'hashedTestPswd123',
            role: 'entity_manager',
            mobileNo: '1111111111'
        });
    }

    t.mock.method(validationHelpers, 'geocodeAddress', async () => ({ lat: 10, lng: 20 }));
    t.mock.method(notificationService, 'createAndQueueNotification', async () => { });
    t.mock.method(Notification, 'create', async () => ({ _id: new mongoose.Types.ObjectId() }));


    await t.test('POST /api/entity - creates a new entity successfully', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: MANAGER_ID.toString(),
            role: 'entity_manager',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/entity')
            .set('Authorization', 'Bearer fake_token')
            .send({
                name: 'New Mock Restaurant',
                email: 'mockrestaurant@example.com',
                address: new mongoose.Types.ObjectId().toString(), // Must be valid ObjectId for schema
                city: 'Test City',
                state: 'Test State',
                contact_no: '9999999999',
                opening_time: '10:00',
                closing_time: '23:00',
                status: 'Open',
                termsAccepted: true,
                owner: MANAGER_ID.toString()
            });

        if (response.status !== 201) {
            console.error(`API failed: ${response.status} ${JSON.stringify(response.body)}`);
        }

        assert.strictEqual(response.status, 201);
        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.message, 'Entity added successfully');
        assert.strictEqual(response.body.data.name, 'New Mock Restaurant');

        // Assert creation in database
        const savedEntity = await Entity.findById(response.body.data._id);
        assert.ok(savedEntity);
        assert.strictEqual(savedEntity.email, 'mockrestaurant@example.com');
    });

    await t.test('POST /api/entity - fails without termsAccepted', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: MANAGER_ID.toString(),
            role: 'entity_manager',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/entity')
            .set('Authorization', 'Bearer fake_token')
            .send({
                name: 'No Terms Restaurant',
                email: 'mockrestaurant@example.com',
                address: new mongoose.Types.ObjectId().toString(),
                contact_no: '9999999999',
                termsAccepted: false
            })
            .expect(400);

        assert.strictEqual(response.body.success, false);
        assert.strictEqual(response.body.message, 'You must accept the Terms and Conditions');
    });

    await t.test('GET /api/admin/entities/:entityId - fetches entity by ID', async (t) => {
        await seedDatabase();

        const ADMIN_ID = new mongoose.Types.ObjectId();
        await User.create({
            _id: ADMIN_ID,
            name: 'Test Admin',
            email: 'admin@example.com',
            password: 'hashedTestPswd123',
            role: 'admin',
            mobileNo: '2222222222'
        });

        // Seed the target entity
        const entity = await Entity.create({
            owner: MANAGER_ID,
            name: 'Existing Mock Restaurant',
            type: 'Cafe',
            email: 'existing@example.com',
            address: new mongoose.Types.ObjectId(),
            city: 'Metro',
            state: 'State',
            status: 'Open',
            audit_status: 'Approved',
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });

        t.mock.method(jwt, 'verify', () => ({
            user_id: ADMIN_ID.toString(),
            role: 'admin',
            isOtpAuth: false
        }));

        const response = await request(app)
            .get(`/api/admin/entities/${entity._id}`)
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.name, 'Existing Mock Restaurant');
    });
});
