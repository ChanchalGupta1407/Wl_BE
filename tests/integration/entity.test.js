const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// Load Mongoose models before app to avoid DB connections
const User = require('../../src/models/user');
const Entity = require('../../src/models/entity');
const Table = require('../../src/models/tables');
const Address = require('../../src/models/address');
const Notification = require('../../src/models/notification');
const KeyHighlight = require('../../src/models/keyhiglights');

// Mock helpers
const validationHelpers = require('../../src/utils/validationHelpers');
const notificationService = require('../../src/services/notificationService');

const logger = require('../../src/utils/logger');
// App handles routing and middleware
const app = require('../../src/app');

test('Entity API Integration Tests', async (t) => {
    // Standardize logging for tests
    logger.level = process.env.LOG_LEVEL || 'error';


    // Common mock for jwt
    t.mock.method(jwt, 'verify', () => ({
        user_id: '111111111111111111111111',
        role: 'entity_manager',
        isOtpAuth: false
    }));

    // Common mock for User.findById
    const mockUser = {
        _id: '111111111111111111111111',
        name: 'Test Entity Manager',
        email: 'manager@example.com',
        role: 'entity_manager'
    };
    const mockQuery = {
        select: function () { return this; },
        populate: async function () { return mockUser; }
    };

    t.mock.method(User, 'findById', () => mockQuery);
    t.mock.method(User, 'find', async () => []); // For admin notifications

    t.mock.method(validationHelpers, 'geocodeAddress', async () => ({ lat: 10, lng: 20 }));
    t.mock.method(notificationService, 'createAndQueueNotification', async () => { });

    t.mock.method(Notification, 'create', async () => ({ _id: new mongoose.Types.ObjectId() }));

    await t.test('POST /api/entities - creates a new entity successfully', async (t) => {
        // Mock Entity behaviors
        t.mock.method(Entity.prototype, 'save', async function () {
            this._id = 'entity123';
            return this;
        });

        // Mock Table search
        t.mock.method(Table, 'find', async () => []);

        const response = await request(app)
            .post('/api/entity')
            .set('Authorization', 'Bearer fake_token')
            .send({
                name: 'New Mock Restaurant',
                email: 'mockrestaurant@example.com',
                address: '123 Mock St',
                contact_no: '9999999999',
                opening_time: '10:00',
                closing_time: '23:00',
                status: 'Open',
                termsAccepted: true
            });

        if (response.status !== 201) {
            throw new Error(`API failed: ${response.status} ${JSON.stringify(response.body)}`);
        }

        assert.strictEqual(response.status, 201);
        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.message, 'Entity added successfully');
        assert.strictEqual(response.body.data.name, 'New Mock Restaurant');
    });

    await t.test('POST /api/entity - fails without termsAccepted', async (t) => {
        const response = await request(app)
            .post('/api/entity')
            .set('Authorization', 'Bearer fake_token')
            .send({
                name: 'No Terms Restaurant',
                email: 'mockrestaurant@example.com',
                address: '123 Mock St',
                contact_no: '9999999999',
                termsAccepted: false
            })
            .expect(400);

        assert.strictEqual(response.body.success, false);
        assert.strictEqual(response.body.message, 'You must accept the Terms and Conditions');
    });

    await t.test('GET /api/admin/entities/:entityId - fetches entity by ID', async (t) => {
        // Provide mock for admin role in jwt
        jwt.verify.mock.restore();
        t.mock.method(jwt, 'verify', () => ({
            user_id: '222222222222222222222222',
            role: 'admin',
            isOtpAuth: false
        }));

        const mockAdmin = { ...mockUser, role: 'admin' };
        const mockAdminQuery = {
            select: function () { return this; },
            populate: async function () { return mockAdmin; }
        };
        User.findById.mock.restore();
        t.mock.method(User, 'findById', () => mockAdminQuery);

        // For `admin/entities/:entityId` it uses `validateRestaurantId` middleware which checks if entity exists in DB.
        // It does `Entity.findById` inside `validateEntityId`.
        const mockEntityQuery = {
            populate: function () { return this; },
            select: function () { return this; },
            lean: async function () {
                return {
                    _id: '60d0fe4f5311236168a109c0',
                    name: 'Existing Mock Restaurant',
                    status: 'Approved'
                };
            },
            exec: async function () {
                return {
                    _id: '60d0fe4f5311236168a109c0',
                    name: 'Existing Mock Restaurant',
                    status: 'Approved'
                };
            },
            then: function (resolve) {
                return resolve({
                    _id: '60d0fe4f5311236168a109c0',
                    name: 'Existing Mock Restaurant',
                    status: 'Approved'
                });
            }
        };

        // We mock Entity.findById
        t.mock.method(Entity, 'findById', () => mockEntityQuery);
        t.mock.method(Table, 'find', () => ({ select: async () => [] }));
        t.mock.method(KeyHighlight, 'find', () => ({ populate: async () => [] }));

        const response = await request(app)
            .get('/api/admin/entities/60d0fe4f5311236168a109c0')
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.name, 'Existing Mock Restaurant');
    });
});
