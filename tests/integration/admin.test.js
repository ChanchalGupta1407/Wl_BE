const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const PaymentTransaction = require('../../src/models/paymentTransaction');
const WalletTransaction = require('../../src/models/walletTransaction');
const User = require('../../src/models/user');
const razorpayService = require('../../src/services/razorpayService');

const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('Admin Transaction API Integration Tests', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'error';


    const mockAdmin = {
        _id: '999999999999999999999999',
        name: 'Admin User',
        email: 'admin@workleisure.in',
        role: 'admin'
    };

    t.mock.method(jwt, 'verify', () => ({
        user_id: '999999999999999999999999',
        role: 'admin',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => ({
        select: function () { return this; },
        populate: function () { return this; },
        lean: async function () { return mockAdmin; },
        session: async function () { return mockAdmin; },
        then: function (resolve) { return resolve(mockAdmin); }
    }));

    await t.test('GET /api/admin/transactions/payments - fetches all payments', async (t) => {
        const mockExec = async () => [{ _id: 'tx_pay_1', status: 'completed' }];
        const mockLimit = () => ({ lean: mockExec });
        const mockSkip = () => ({ limit: mockLimit });
        const mockSort = () => ({ skip: mockSkip });
        const mockPopulate2 = () => ({ sort: mockSort });
        const mockPopulate1 = () => ({ populate: mockPopulate2 });

        t.mock.method(PaymentTransaction, 'find', () => ({
            populate: mockPopulate1
        }));

        t.mock.method(PaymentTransaction, 'countDocuments', async () => 1);

        const response = await request(app)
            .get('/api/admin/transactions/payments')
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(Array.isArray(response.body.data));
    });

    await t.test('POST /api/admin/transactions/payments/:id/refund - issues refund', async (t) => {
        t.mock.method(PaymentTransaction, 'findById', () => ({
            _id: 'tx_pay_1',
            status: 'completed',
            paymentId: 'pay_123',
            amount: 500,
            save: async function () { return this; }
        }));

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));
        t.mock.method(razorpayService, 'createRefund', async () => ({ id: 'rfnd_123' }));

        const response = await request(app)
            .post('/api/admin/transactions/payments/tx_pay_1/refund')
            .set('Authorization', 'Bearer fake_admin_token')
            .send({ reason: 'Customer requested' })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.message.includes('successfully'));
        assert.strictEqual(response.body.data.refundId, 'rfnd_123');
    });

    await t.test('GET /api/admin/transactions/stats - returns summary stats', async (t) => {
        t.mock.method(PaymentTransaction, 'aggregate', async () => [
            { _id: 'completed', count: 10, totalAmount: 5000 }
        ]);

        t.mock.method(WalletTransaction, 'aggregate', async () => [
            { _id: 'completed', count: 5, totalAmount: 1000 }
        ]);

        const response = await request(app)
            .get('/api/admin/transactions/stats')
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.data.payments.completed);
        assert.strictEqual(response.body.data.payments.completed.count, 10);
        assert.strictEqual(response.body.data.payments.completed.totalAmount, 5000);
    });
});
