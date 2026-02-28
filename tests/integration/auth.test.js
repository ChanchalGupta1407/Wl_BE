const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const bcrypt = require('bcryptjs');

// Mock Razorpay ENV variables so require doesn't fail
process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

// Must mock mongoose models before importing app to avoid actual DB calls if any stray calls exist
const User = require('../../src/models/user');
const Entity = require('../../src/models/entity');
const Organisation = require('../../src/models/organisation');
const admin = require('firebase-admin');

const logger = require('../../src/utils/logger');
// We import the app for supertest
const app = require('../../src/app');

test('Auth API Integration Tests', async (t) => {
    // Standardize logging for tests
    logger.level = process.env.LOG_LEVEL || 'error';


    await t.test('POST /api/login - successfully authenticates user', async (t) => {
        // Setup mock user
        const dummyUser = {
            _id: '111111111111111111111111',
            name: 'Test User',
            email: 'test@example.com',
            password: 'hashedpassword',
            role: 'user',
            isVerified: true,
            status: 'Active',
            isNewUser: false,
            save: async () => { } // Mock save for fcmToken
        };

        // Mock User.findOne to return dummyUser
        t.mock.method(User, 'findOne', async (query) => {
            if (query.email === 'test@example.com') return dummyUser;
            return null;
        });

        // Mock Organization find
        t.mock.method(Organisation, 'findOne', async () => null);

        // Mock bcrypt to always return true for this test
        t.mock.method(bcrypt, 'compare', async () => true);

        const response = await request(app)
            .post('/api/login')
            .send({
                email: 'test@example.com',
                password: 'Password123'
            })
            .expect('Content-Type', /json/)
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.accessToken);
        assert.ok(response.body.refreshToken);
        assert.strictEqual(response.body.user.email, 'test@example.com');
    });

    await t.test('POST /api/login - fails with invalid credentials', async (t) => {
        const dummyUser = {
            email: 'test@example.com',
            password: 'hashedpassword',
            isVerified: true,
            status: 'Active',
        };

        t.mock.method(User, 'findOne', async () => dummyUser);

        // Mock bcrypt to return false (wrong password)
        t.mock.method(bcrypt, 'compare', async () => false);

        const response = await request(app)
            .post('/api/login')
            .send({
                email: 'test@example.com',
                password: 'WrongPassword'
            })
            .expect(401);

        assert.strictEqual(response.body.success, false);
        assert.strictEqual(response.body.message, 'Incorrect password');
    });

    await t.test('POST /api/verify_user_and_login - successfully verifies firebase token', async (t) => {


        const dummyUser = {
            _id: '222222222222222222222222',
            name: 'Phone User',
            email: 'phone@example.com',
            contact_no: '+1234567890',
            role: 'user',
            isVerified: true,
            status: 'Active',
            isNewUser: false,
            save: async () => { }
        };

        t.mock.method(User, 'findOne', async () => dummyUser);
        t.mock.method(Organisation, 'findOne', async () => null);

        const response = await request(app)
            .post('/api/verify_user_and_login')
            .send({
                idToken: 'valid_token',
                contact_number: '+1234567890'
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.accessToken);
        assert.strictEqual(response.body.user.name, 'Phone User');
    });

    await t.test('POST /api/verify_user_and_login - returns 404 if phone not registered', async (t) => {

        t.mock.method(User, 'findOne', async () => null);

        const response = await request(app)
            .post('/api/verify_user_and_login')
            .send({
                idToken: 'valid_token',
                contact_number: '+1999999999'
            })
            .expect(404);

        assert.strictEqual(response.body.success, false);
        assert.strictEqual(response.body.message, 'User not found with that contact number');
    });
});
