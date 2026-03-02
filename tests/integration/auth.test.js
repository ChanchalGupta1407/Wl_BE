const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const User = require('../../src/models/user');
const Organisation = require('../../src/models/organisation');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Auth API Integration Tests (In-Memory DB)', async (t) => {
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

    const USER_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        // Hash password as the real application would
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash('Password123', salt);

        await User.create({
            _id: USER_ID,
            name: 'Test Auth User',
            email: 'auth_user@example.com',
            password: hashedPassword,
            role: 'professional',
            mobileNo: '1111111111',
            isVerified: true,
            status: 'Active',
            isNewUser: false
        });
    }

    await t.test('POST /api/login - successfully authenticates user', async (t) => {
        await seedDatabase();

        const response = await request(app)
            .post('/api/login')
            .send({
                email: 'auth_user@example.com',
                password: 'Password123'
            })
            .expect('Content-Type', /json/)
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.accessToken);
        assert.ok(response.body.refreshToken);
        assert.strictEqual(response.body.user.email, 'auth_user@example.com');
    });

    await t.test('POST /api/login - fails with invalid password', async (t) => {
        await seedDatabase();

        const response = await request(app)
            .post('/api/login')
            .send({
                email: 'auth_user@example.com',
                password: 'WrongPassword'
            })
            .expect(401);

        assert.strictEqual(response.body.success, false);
        assert.strictEqual(response.body.message, 'Incorrect password');
    });

    await t.test('POST /api/verify_user_and_login - successfully logs in registered phone user', async (t) => {
        const PHONE_USER_ID = new mongoose.Types.ObjectId();
        await User.create({
            _id: PHONE_USER_ID,
            name: 'Phone User',
            email: 'phone@example.com',
            password: 'hashedTestPswd123',
            contact_no: '+1234567890',
            mobileNo: '1234567890',
            role: 'professional',
            isVerified: true,
            status: 'Active',
            isNewUser: false
        });

        // We still need to mock firebase verification, as we cannot generate a true 'valid_token'
        // that a real firebase server would accept. We mock the controller logic temporarily or 
        // bypass the firebase middleware. In this repo, auth routes are often straightforward.
        // Assuming there's a Firebase token verifier inside the controller we can intercept:
        const admin = require('firebase-admin');
        t.mock.method(admin.auth(), 'verifyIdToken', async () => ({ uid: 'fake_uid', phone_number: '+1234567890' }));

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
        const admin = require('firebase-admin');
        t.mock.method(admin.auth(), 'verifyIdToken', async () => ({ uid: 'fake_uid', phone_number: '+1999999999' }));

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
