const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const WalletTransaction = require('../../src/models/walletTransaction');
const CreditPoint = require('../../src/models/creditpoint');
const Entity = require('../../src/models/entity');
const User = require('../../src/models/user');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('Wallet API Integration Tests', async (t) => {
    logger.level = 'error';

    const USER_ID = '111111111111111111111111';
    const ENTITY_ID = '222222222222222222222222';

    const mockUser = {
        _id: USER_ID,
        name: 'Test User',
        email: 'user@example.com',
        role: 'user',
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

    t.mock.method(jwt, 'verify', () => ({
        user_id: USER_ID,
        role: 'user',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => mockQuery(mockUser));
    t.mock.method(User, 'findOne', () => mockQuery(mockUser));
    t.mock.method(Entity, 'findById', () => mockQuery({ _id: ENTITY_ID, walletBalance: 25000, name: 'Biz', cashoutFrequency: 'Manual' }));
    t.mock.method(Entity, 'findOne', () => mockQuery({ _id: ENTITY_ID, walletBalance: 25000, name: 'Biz', cashoutFrequency: 'Manual' }));
    t.mock.method(CreditPoint, 'aggregate', () => mockQuery([{ totalPoints: 1000 }]));
    t.mock.method(WalletTransaction, 'aggregate', () => mockQuery([{ totalPending: 0 }]));

    await t.test('GET /api/wallet/details - fetches balances correctly', async (t) => {
        const response = await request(app)
            .get('/api/wallet/details')
            .set('Authorization', 'Bearer fake_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.creditBalance, 1000);
        assert.strictEqual(response.body.entityWalletBalance, 25000);
    });

    await t.test('POST /api/wallet/add-money - adds points', async (t) => {
        t.mock.method(CreditPoint, 'create', async () => ({}));

        const response = await request(app)
            .post('/api/wallet/add-money')
            .set('Authorization', 'Bearer fake_token')
            .send({ amount: 500 })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.newCreditBalance, 1000);
    });

    await t.test('POST /api/wallet/cashout-request - requires entity manager role', async (t) => {
        const response = await request(app)
            .post('/api/wallet/cashout-request')
            .set('Authorization', 'Bearer fake_token')
            .send({ amount: 1000 })
            .expect(403);

        assert.ok(response.body.msg.toLowerCase().includes('not authorized'));
    });

    await t.test('POST /api/wallet/cashout-request - allows entity_manager', async (t) => {
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'entity_manager',
            isOtpAuth: false,
            entity_id: ENTITY_ID
        }));

        t.mock.method(User, 'findById', () => mockQuery({ ...mockUser, role: 'entity_manager' }));
        t.mock.method(Entity, 'findById', () => mockQuery({
            _id: ENTITY_ID,
            walletBalance: 200000,
            cashoutFrequency: 'Manual',
            bankDetails: { accountNumber: '1234', ifsc: 'WLEI000' }
        }));
        t.mock.method(WalletTransaction, 'create', async () => ({ _id: 'tx_cashout' }));

        const response = await request(app)
            .post('/api/wallet/cashout-request')
            .set('Authorization', 'Bearer fake_token_manager')
            .send({ amount: 1000 })
            .expect(201);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.message, 'Cashout request created successfully');

        // Restore
        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID,
            role: 'user',
            isOtpAuth: false
        }));
    });

    await t.test('POST /api/wallet/cashout-complete - requires admin role', async (t) => {
        const response = await request(app)
            .post('/api/wallet/cashout-complete')
            .set('Authorization', 'Bearer fake_token')
            .send({ transactionId: 'some_tx' })
            .expect(403);

        assert.ok(response.body.msg.toLowerCase().includes('not authorized'));
    });
});
