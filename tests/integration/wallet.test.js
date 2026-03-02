const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const WalletTransaction = require('../../src/models/walletTransaction');
const CreditPoint = require('../../src/models/creditpoint');
const Entity = require('../../src/models/entity');
const User = require('../../src/models/user');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Wallet API Integration Tests (In-Memory DB)', async (t) => {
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
    const ENTITY_MANAGER_ID = new mongoose.Types.ObjectId();
    const ADMIN_ID = new mongoose.Types.ObjectId();
    const ENTITY_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Regular User',
            email: 'user@example.com',
            role: 'user',
            mobileNo: '1111111111'
        });

        await User.create({
            _id: ENTITY_MANAGER_ID,
            name: 'Entity Manager',
            email: 'manager@example.com',
            role: 'entity_manager',
            mobileNo: '2222222222'
        });

        await User.create({
            _id: ADMIN_ID,
            name: 'System Admin',
            email: 'admin@example.com',
            role: 'admin',
            mobileNo: '3333333333'
        });

        await Entity.create({
            _id: ENTITY_ID,
            owner: ENTITY_MANAGER_ID,
            name: 'Biz Entity',
            business_name: 'Biz Center',
            type: 'Cafe',
            address: '123 Main St',
            city: 'Metro',
            state: 'State',
            walletBalance: 25000,
            cashoutFrequency: 'Manual',
            bankDetails: {
                accountNumber: '123456789',
                ifsc: 'WLEI0001'
            }
        });

        // Seed user credit points
        await CreditPoint.create({
            user: USER_ID,
            points: 1000,
            redeemedPoints: 0,
            source: 'Admin',
            referenceId: 'Welcome Bonus'
        });
    }

    await t.test('GET /api/wallet/details - fetches balances correctly', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'user',
            isOtpAuth: false
        }));

        const response = await request(app)
            .get('/api/wallet/details')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.creditBalance, 1000); // 1000 seeded
        assert.strictEqual(response.body.entityWalletBalance, 0); // They don't have an entity attached as role: user
    });

    await t.test('GET /api/wallet/details - fetches entity balances correctly for manager', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: ENTITY_MANAGER_ID.toString(),
            role: 'entity_manager',
            isOtpAuth: false,
            entity_id: ENTITY_ID.toString() // Included by middleware for managers
        }));

        const response = await request(app)
            .get('/api/wallet/details')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.entityWalletBalance, 25000);
    });

    await t.test('POST /api/wallet/add-money - adds points (deprecated flow context)', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'user',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/wallet/add-money')
            .set('Authorization', 'Bearer fake_token')
            .send({ amount: 500 })
            .expect(200);

        assert.strictEqual(response.body.success, true);

        // Check DB for new credits
        const credits = await CreditPoint.find({ user: USER_ID });
        const total = credits.reduce((acc, curr) => acc + (curr.points - curr.redeemedPoints), 0);
        assert.strictEqual(total, 1500); // 1000 seeded + 500 added
    });

    await t.test('POST /api/wallet/cashout-request - requires entity manager role', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'user',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/wallet/cashout-request')
            .set('Authorization', 'Bearer fake_token')
            .send({ amount: 1000 })
            .expect(403);

        assert.ok(response.body.msg.toLowerCase().includes('not authorized'));
    });

    await t.test('POST /api/wallet/cashout-request - allows entity_manager', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: ENTITY_MANAGER_ID.toString(),
            role: 'entity_manager',
            isOtpAuth: false,
            entity_id: ENTITY_ID.toString()
        }));

        const response = await request(app)
            .post('/api/wallet/cashout-request')
            .set('Authorization', 'Bearer fake_token_manager')
            .send({ amount: 10000 })
            .expect(201);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.message, 'Cashout request created successfully');

        // Assert DB state directly
        const txs = await WalletTransaction.find({ related_entity: ENTITY_ID });
        assert.strictEqual(txs.length, 1);
        assert.strictEqual(txs[0].amount, 10000);
        assert.strictEqual(txs[0].status, 'pending');
        assert.strictEqual(txs[0].transaction_type, 'cashout');

        // Assert Entity wallet balance dropped
        const entity = await Entity.findById(ENTITY_ID);
        assert.strictEqual(entity.walletBalance, 15000); // 25000 - 10000
    });

    await t.test('POST /api/wallet/cashout-complete - requires admin role', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: ENTITY_MANAGER_ID.toString(), // A manager trying to approve their own cashout
            role: 'entity_manager',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/wallet/cashout-complete')
            .set('Authorization', 'Bearer fake_token')
            .send({ transactionId: 'some_tx' })
            .expect(403);

        assert.ok(response.body.msg.toLowerCase().includes('not authorized'));
    });
});
